// 星座运势：抓取星座屋公开页面解析落库（全站共享缓存）＋用户偏好＋AI 问答
import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import { HttpError } from "./errors";
import { gatewayChatStream } from "./ai/gateway";
import { fetchPage } from "./horoscope-fetch";
import { PERIOD_NAMES, SIGN_SLUGS, signBySlug, type Period, type Sign } from "@/lib/horoscope/signs";
import type { UserRow } from "./users";

export type FortuneData = {
  stars?: { all: number; love: number; work: number; money: number; health?: number };
  indices?: { health?: number; talk?: number };
  lucky?: { color?: string; number?: number; match?: string };
  quote?: string;
  dateLabel?: string;
  paras: Array<{ title: string; color: string; text: string }>;
  trend?: Array<{ name: string; data: number[] }>;
};

const PARA_COLORS: Record<string, string> = { 综合运势: "#49ACDE", 爱情运势: "#EB89B0", 事业学业: "#8FBC8F", 财富运势: "#FFA500", 健康运势: "#ABD358" };
const TTL_MS: Record<Period, number> = { today: 6 * 3600e3, tomorrow: 6 * 3600e3, week: 24 * 3600e3, month: 24 * 3600e3, year: 7 * 24 * 3600e3 };
const pad = (n: number) => String(n).padStart(2, "0");
const cnParts = (now: Date) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
};
const dateStr = (t: Date) => `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;

// 周期缓存键：今日/明日按日期，本周按周一日期，本月/今年按月/年
export function periodKey(period: Period, now: Date = new Date()): string {
  const { y, m, d } = cnParts(now);
  const base = new Date(Date.UTC(y, m - 1, d));
  if (period === "today") return dateStr(base);
  if (period === "tomorrow") return dateStr(new Date(base.getTime() + 86400e3));
  if (period === "week") return dateStr(new Date(base.getTime() - ((base.getUTCDay() + 6) % 7) * 86400e3));
  if (period === "month") return `${y}-${pad(m)}`;
  return String(y);
}

const stripTags = (s: string) => s.replace(/<small>[\s\S]*?<\/small>/g, "").replace(/<[^>]+>/g, "").replace(/星&座&屋/g, "").replace(/\s+/g, " ").trim();

// 解析星座屋运势页：今日页含星级/指数/幸运信息/走势数据，周月年页只有五段详解
export function parseFortune(html: string): FortuneData {
  const out: FortuneData = { paras: [] };
  const stars: Record<string, number> = {};
  for (const m of html.matchAll(/<label>(综合运势|爱情运势|事业学业|财富运势|健康指数)：<\/label><span class="star_m[^"]*"><em style=" width:(\d+)px;/g)) {
    stars[m[1]!] = Math.round(Number(m[2]) / 16);
  }
  if (stars["综合运势"] != null) out.stars = { all: stars["综合运势"]!, love: stars["爱情运势"] ?? 0, work: stars["事业学业"] ?? 0, money: stars["财富运势"] ?? 0, ...(stars["健康指数"] != null ? { health: stars["健康指数"] } : {}) };
  const health = html.match(/<label>健康指数：<\/label>(\d+)%/);
  const talk = html.match(/<label>商谈指数：<\/label>(\d+)%/);
  if (health || talk) out.indices = { ...(health ? { health: Number(health[1]) } : {}), ...(talk ? { talk: Number(talk[1]) } : {}) };
  const color = html.match(/<label>幸运颜色：<\/label>([^<]+)</);
  const num = html.match(/<label>幸运数字：<\/label>(\d+)/);
  const match = html.match(/<label>(?:速配星座|幸运星座)：<\/label>([^<]+)</);
  if (color || num || match) out.lucky = { ...(color ? { color: color[1]!.trim() } : {}), ...(num ? { number: Number(num[1]) } : {}), ...(match ? { match: match[1]!.trim() } : {}) };
  const quote = html.match(/<label>短评：<\/label>([^<]+)</);
  if (quote) out.quote = quote[1]!.trim();
  const label = html.match(/今日运势<small>([^<]+)<\/small>/);
  if (label) out.dateLabel = label[1]!.trim();
  for (const m of html.matchAll(/<p><strong class="p\d">([^<]+)<\/strong><span>([\s\S]*?)<\/span><\/p>/g)) {
    const title = m[1]!.trim();
    const text = stripTags(m[2]!);
    if (text) out.paras.push({ title, color: PARA_COLORS[title] ?? "#8E8E93", text });
  }
  const trend: Array<{ name: string; data: number[] }> = [];
  for (const m of html.matchAll(/name:\s*"((?:[^"\\]|\\.)*)",data:\s*\[([^\]]*)\]/g)) {
    let name = "";
    try { name = JSON.parse(`"${m[1]}"`); } catch { continue; }
    if (!/指数$/.test(name) || /预计/.test(name)) continue;
    const data = m[2]!.split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x));
    if (data.length) trend.push({ name: name.replace(/指数$/, ""), data });
  }
  if (trend.length) out.trend = trend;
  if (out.paras.length < 5) throw new HttpError(502, "FORTUNE_PARSE_FAILED");
  return out;
}

const parseJson = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

// 缓存优先；过期才抓；抓取或解析失败时回退最近一次缓存
export async function getFortune(sign: string, period: Period): Promise<{ data: FortuneData; fetchedAt: string; stale: boolean }> {
  if (!SIGN_SLUGS.includes(sign)) throw new HttpError(400, "UNKNOWN_SIGN");
  const key = periodKey(period);
  const [rows] = await database().query<any[]>("SELECT data, fetched_at FROM horoscope_fortunes WHERE sign = ? AND period = ? AND period_key = ?", [sign, period, key]);
  const row = rows[0];
  if (row && Date.now() - new Date(row.fetched_at).getTime() < TTL_MS[period]) {
    return { data: parseJson(row.data), fetchedAt: row.fetched_at, stale: false };
  }
  try {
    const data = parseFortune(await fetchPage(sign, period));
    await database().query(
      "INSERT INTO horoscope_fortunes (sign, period, period_key, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), fetched_at = CURRENT_TIMESTAMP",
      [sign, period, key, JSON.stringify(data)],
    );
    return { data, fetchedAt: new Date().toISOString(), stale: false };
  } catch (e) {
    if (row) return { data: parseJson(row.data), fetchedAt: row.fetched_at, stale: true };
    throw e instanceof HttpError ? e : new HttpError(502, "FORTUNE_UNAVAILABLE", "运势暂时获取失败，请稍后再试");
  }
}

export async function getSign(userId: number): Promise<string | null> {
  const [rows] = await database().query<any[]>("SELECT sign FROM horoscope_prefs WHERE user_id = ?", [userId]);
  return rows[0]?.sign ?? null;
}

export async function setSign(userId: number, sign: string): Promise<void> {
  if (!signBySlug(sign)) throw new HttpError(400, "UNKNOWN_SIGN");
  await database().query("INSERT INTO horoscope_prefs (user_id, sign) VALUES (?, ?) ON DUPLICATE KEY UPDATE sign = VALUES(sign)", [userId, sign]);
}

export type ChatMsg = { role: "user" | "assistant"; content: string; sign: string; period: Period; createdAt: string };

export async function listChats(userId: number, limit = 60): Promise<ChatMsg[]> {
  const [rows] = await database().query<any[]>(
    "SELECT role, content, sign, period, created_at FROM horoscope_chats WHERE user_id = ? ORDER BY id DESC LIMIT ?",
    [userId, limit],
  );
  return rows.reverse().map((r) => ({ role: r.role, content: r.content, sign: r.sign, period: r.period, createdAt: r.created_at }));
}

export async function addChat(userId: number, role: "user" | "assistant", sign: string, period: Period, content: string): Promise<void> {
  await database().query<ResultSetHeader>("INSERT INTO horoscope_chats (user_id, role, sign, period, content) VALUES (?, ?, ?, ?, ?)", [userId, role, sign, period, content]);
}

export async function clearChats(userId: number): Promise<void> {
  await database().query("DELETE FROM horoscope_chats WHERE user_id = ?", [userId]);
}

function fortuneContext(sign: Sign, period: Period, data: FortuneData): string {
  const lines = [`用户星座：${sign.name}（${sign.range}，${sign.element}，守护星${sign.planet}）。性格参考：${sign.traits}`, `当前查看周期：${PERIOD_NAMES[period]}运势。`];
  if (data.stars) lines.push(`星级（1-5）：综合 ${data.stars.all}，爱情 ${data.stars.love}，事业学业 ${data.stars.work}，财富 ${data.stars.money}。`);
  if (data.indices) lines.push(`健康指数 ${data.indices.health}%，商谈指数 ${data.indices.talk}%。`);
  if (data.lucky) lines.push(`幸运颜色 ${data.lucky.color}，幸运数字 ${data.lucky.number}，速配星座 ${data.lucky.match}。`);
  if (data.quote) lines.push(`短评：${data.quote}。`);
  for (const p of data.paras) lines.push(`${p.title}：${p.text}`);
  return lines.join("\n");
}

const CHAT_SYSTEM = [
  "你是一位观点明确、说辞具体的星座运势顾问，风格参考「白桃星座」周运：先一句话点明本周期主题，再按生活场景展开。",
  "回答紧扣给定运势数据（星级、指数、短评、各段详解），把其中的倾向翻译成具体场景里的预测和可直接照做的建议：与长辈/上级怎么相处、单身者怎么把握机会、有伴侣者适合聊什么、工作学习注意哪个环节、钱怎么花、身体防哪些小毛病（如咽喉不适、口腔溃疡、预留复查时间、防迟到）。",
  "给明确判断和做法，不写「可能好也可能坏」「见仁见智」「或许……或许……」这类两可话；数据里没有的凶吉不要编造，但要把已有倾向落到具体场景。",
  "解读整个周期运势时按场景分段写 300-500 字，结尾单独一行给一句「好运口号」（如：适度让步，会为你开启更多机遇）；其他提问 100-250 字直接回答。",
  "用「你」称呼，中文，分段自然，不用标题和列表堆砌，不堆砌形容词。涉及医疗、投资、法律等重大决策给倾向性参考并提醒以专业意见为准。",
].join("\n");

// 流式问答：上下文＝星座档案＋当前周期运势＋最近几轮对话；回答结束后落库
export async function askStream(user: UserRow, question: string, period: Period) {
  const signSlug = await getSign(user.id);
  const sign = signSlug ? signBySlug(signSlug) : null;
  if (!sign) throw new HttpError(400, "NO_SIGN", "先选择你的星座");
  const { data } = await getFortune(sign.slug, period);
  const history = (await listChats(user.id, 60)).filter((m) => m.sign === sign.slug).slice(-8).map((m) => ({ role: m.role, content: m.content }));
  await addChat(user.id, "user", sign.slug, period, question);
  const { stream, model } = await gatewayChatStream(
    { user, appCode: "horoscope", purpose: "text" },
    {
      messages: [
        { role: "system", content: CHAT_SYSTEM },
        { role: "user", content: fortuneContext(sign, period, data) },
        ...history,
        { role: "user", content: question },
      ],
      tool_choice: "none", max_tokens: 1200, temperature: 0.7,
    },
    "gemini-4-hydrogen",
  );
  // 透传上游 SSE，同时累积正文；正常结束或中途取消都把已生成部分落库
  const dec = new TextDecoder();
  let buf = "", text = "", saved = false;
  const save = async () => {
    if (saved || !text.trim()) return;
    saved = true;
    await addChat(user.id, "assistant", sign.slug, period, text.trim()).catch((e) => console.error("问答落库失败", e));
  };
  const reader = stream.getReader();
  const wrapped = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const { done, value } = await reader.read();
        if (done) { await save(); ctrl.close(); return; }
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          const payload = line.startsWith("data:") ? line.slice(5).trim() : "";
          if (!payload || payload === "[DONE]") continue;
          try { text += JSON.parse(payload).choices?.[0]?.delta?.content ?? ""; } catch { /* 非 JSON 行忽略 */ }
        }
        ctrl.enqueue(value);
      } catch (e) {
        await save();
        ctrl.error(e);
      }
    },
    async cancel() { await save(); return reader.cancel(); },
  });
  return { stream: wrapped, model };
}

const starStr = (n: number) => "★".repeat(Math.max(0, Math.min(5, n))) + "☆".repeat(Math.max(0, 5 - Math.min(5, n)));

// 首页卡片：未选星座给空态，已选展示今日四项关键信息
export async function widgetData(user: UserRow) {
  const signSlug = await getSign(user.id);
  const sign = signSlug ? signBySlug(signSlug) : null;
  if (!sign) return { title: "星座运势", link: "/horoscope", empty: "选择你的星座，查看今日运势", items: [] };
  try {
    const { data } = await getFortune(sign.slug, "today");
    if (!data.stars) return { title: "星座运势", link: "/horoscope", empty: "今日运势更新中", items: [] };
    return {
      title: "星座运势", link: "/horoscope",
      items: [
        { label: `${sign.name} · 综合`, value: starStr(data.stars.all) },
        { label: "爱情", value: starStr(data.stars.love) },
        { label: "财富", value: starStr(data.stars.money) },
        { label: "今日短评", value: data.quote ?? "—" },
      ],
    };
  } catch {
    return { title: "星座运势", link: "/horoscope", empty: "今日运势更新中", items: [] };
  }
}
