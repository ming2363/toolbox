// MBTI 测试记录存取＋AI 解读＋人格画像生成
import type { ResultSetHeader } from "mysql2";
import { z } from "zod";
import { database } from "./db";
import { HttpError } from "./errors";
import { gatewayChat, gatewayImage } from "./ai/gateway";
import { DIMENSIONS, EXT_DIMENSIONS, EXT_QUESTIONS, QUESTIONS, TYPE_META, scoreAnswers, scoreAnswers64, subtypeLabel, type Scores, type Scores64 } from "@/lib/mbti/bank";
import type { UserRow } from "./users";

export const answersSchema = z.array(z.number().int().min(1).max(5)).length(QUESTIONS.length);
export const answers64Schema = z.array(z.number().int().min(1).max(5)).length(QUESTIONS.length + EXT_QUESTIONS.length);
export const kindSchema = z.enum(["16", "64"]).default("16");

const parseJson = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

export async function createTest(user: UserRow, answers: number[], kind: "16" | "64" = "16") {
  const { type, scores } = kind === "64" ? scoreAnswers64(answers) : scoreAnswers(answers);
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO mbti_tests (user_id, kind, answers, scores, type) VALUES (?, ?, ?, ?, ?)",
    [user.id, kind, JSON.stringify(answers), JSON.stringify(scores), type],
  );
  return { id: r.insertId, type, scores };
}

export async function listTests(userId: number) {
  const [rows] = await database().query<any[]>(
    "SELECT id, kind, type, created_at, image_data IS NOT NULL AS has_image FROM mbti_tests WHERE user_id = ? ORDER BY id DESC LIMIT 100",
    [userId],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, type: r.type, createdAt: r.created_at, hasImage: !!r.has_image }));
}

// 不取画像大字段，只带 hasImage 标记
async function requireTest(userId: number, id: number) {
  const [rows] = await database().query<any[]>(
    "SELECT id, kind, answers, scores, type, interpretation, created_at, image_data IS NOT NULL AS has_image FROM mbti_tests WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  const r = rows[0];
  if (!r) throw new HttpError(404, "NOT_FOUND");
  return r;
}

export async function getTest(userId: number, id: number) {
  const r = await requireTest(userId, id);
  const scores = parseJson(r.scores) as Scores;
  return {
    id: r.id, kind: r.kind, type: r.type, scores,
    answers: parseJson(r.answers) as number[],
    interpretation: r.interpretation as string | null,
    hasImage: !!r.has_image, createdAt: r.created_at,
    meta: TYPE_META[r.type.slice(0, 4)] ?? null,
  };
}

export async function deleteTest(userId: number, id: number) {
  await requireTest(userId, id);
  await database().query("DELETE FROM mbti_tests WHERE id = ? AND user_id = ?", [id, userId]);
}

function interpretPrompt(type: string, scores: Scores64): string {
  const meta = TYPE_META[type.slice(0, 4)];
  const dims = DIMENSIONS.map((d) => {
    const sum = scores[d.dim];
    const pole = sum > 24 ? d.right : d.left;
    const pct = Math.round((Math.abs(sum - 24) / 16) * 100);
    return `${d.topic}：${pole.letter}（${pole.label}），偏好强度 ${pct}%`;
  }).join("；");
  if (type.length !== 8) return `我的 OEJTS 1.2 人格测试结果是 ${type}${meta ? `（${meta.name}）` : ""}。${dims}。请为我写一份专属解读。`;
  const ext = EXT_DIMENSIONS.map((d) => {
    const sum = scores[d.dim];
    const pole = sum > 24 ? d.right : d.left;
    const pct = Math.round((Math.abs(sum - 24) / 16) * 100);
    return `${d.topic}：${pole.letter}（${pole.label}），倾向强度 ${pct}%`;
  }).join("；");
  return `我的 OEJTS 1.2 人格测试结果是 ${type.slice(0, 4)}${meta ? `（${meta.name}）` : ""}。${dims}。附加亚型维度（本应用基于 IPIP 公有领域题测量）：${ext}，亚型为「${subtypeLabel(type)}」。请把亚型气质融入解读（尤其是性格底色与人际相处），为我写一份专属解读。`;
}

const INTERPRET_SYSTEM = [
  "你是一位熟悉荣格心理类型理论的人格分析师，为基于 OEJTS 1.2 公开量表（MBTI 16 型的开放近似测量）的测试结果撰写中文解读。",
  "结合四个维度的偏好强度写出针对性内容：强度高的维度特征鲜明，接近中点（强度低于 25%）的维度要指出两面性，不要套模板。",
  "输出 5 个小节，每节以「## 标题」开头（依次为：性格底色、优势与盲点、工作与学习、人际相处、成长建议），标题下 1 个自然段，每段 80-150 字。",
  "语气平实友好，用「你」称呼，不堆砌形容词，不出现测试免责声明、量表说明或英文缩写解释以外的元信息。总字数 600 字左右。",
].join("\n");

export async function interpretTest(user: UserRow, id: number): Promise<string> {
  const r = await requireTest(user.id, id);
  if (r.interpretation) return r.interpretation;
  const out = await gatewayChat(
    { user, appCode: "mbti", purpose: "text" },
    { messages: [{ role: "system", content: INTERPRET_SYSTEM }, { role: "user", content: interpretPrompt(r.type, parseJson(r.scores) as Scores64) }], tool_choice: "none", max_tokens: 2000, temperature: 0.7 },
  );
  const text = String(out.json.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new HttpError(502, "AI_EMPTY", "解读生成失败，请重试");
  await database().query("UPDATE mbti_tests SET interpretation = ? WHERE id = ?", [text, id]);
  return text;
}

function imagePrompt(type: string): string {
  const meta = TYPE_META[type.slice(0, 4)];
  if (!meta) throw new HttpError(400, "UNKNOWN_TYPE");
  const sub = subtypeLabel(type);
  const subTone: Record<string, string> = { A: "自信笃定", O: "敏感自省", H: "温暖亲和", C: "清冷疏离" };
  const extra = type.length === 8 ? [subTone[type[5]!], subTone[type[7]!]].filter(Boolean) : [];
  return [
    "2:3 竖版单人现代插画，人格类型收藏卡主视觉，细腻纹理与柔和光影的半写实数字绘画，气质清新有故事感。",
    `这是 ${type.slice(0, 4)}（${meta.name}${sub ? `，亚型「${sub}」` : ""}）人格类型的艺术化角色：一位约 20 岁的年轻人，关键词为${[...meta.keywords, ...extra].join("、")}。美术方向：${meta.art}。`,
    "人物半身构图占画面上部三分之二，神态与姿势体现关键词气质；背景意象虚实相间，配色遵循美术方向，主色覆盖大部分画面。",
    "不要文字、字母、标识、边框、水印；不要多个人物；并非任何真实人物的肖像。",
  ].join("\n");
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

// 生成人格画像并落库；已生成过直接返回。请求体与知命人物画一致（百炼原生格式）
export async function generateImage(user: UserRow, id: number): Promise<void> {
  const r = await requireTest(user.id, id);
  if (r.has_image) return;
  const json: any = await gatewayImage({ user, appCode: "mbti" }, {
    input: { messages: [{ role: "user", content: [{ text: imagePrompt(r.type) }] }] },
    parameters: { size: "1024*1536", n: 1, watermark: false },
  });
  const imageUrl = json.data?.[0]?.url ?? json.output?.choices?.[0]?.message?.content?.find((c: any) => c.image)?.image;
  if (!imageUrl) throw new HttpError(502, "IMAGE_MISSING", "画像生成失败，请重试");
  const url = new URL(imageUrl);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".aliyuncs.com")) throw new HttpError(502, "IMAGE_HOST_INVALID");
  const res = await fetch(url, { redirect: "error", cache: "no-store" });
  const mime = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
  if (!res.ok || !["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new HttpError(502, "IMAGE_DOWNLOAD_FAILED", "画像下载失败，请重试");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new HttpError(502, "IMAGE_TOO_LARGE");
  await database().query("UPDATE mbti_tests SET image_data = ?, image_mime = ? WHERE id = ?", [bytes, mime, id]);
}

export async function getImage(userId: number, id: number): Promise<{ data: Buffer; mime: string }> {
  const [rows] = await database().query<any[]>("SELECT image_data, image_mime FROM mbti_tests WHERE id = ? AND user_id = ?", [id, userId]);
  const r = rows[0];
  if (!r?.image_data) throw new HttpError(404, "NOT_FOUND");
  return { data: r.image_data, mime: r.image_mime };
}
