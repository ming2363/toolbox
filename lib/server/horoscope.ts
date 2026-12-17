// 星座运势：抓取星座屋公开页面解析落库（全站共享缓存）＋用户偏好＋AI 问答
import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import { HttpError } from "./errors";
import { gatewayChat, gatewayChatStream } from "./ai/gateway";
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

export type Reading = { opening: string; sections: Array<{ key: string; text: string }>; slogan: string };
const READING_KEYS = ["all", "single", "couple", "study", "work", "money", "health"];

// 校验 AI 改写结果：开头一句＋至少五个场景段＋口号，容忍 markdown 代码围栏
export function parseReading(raw: string): Reading | null {
  const s = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    const j = JSON.parse(s);
    if (typeof j?.opening !== "string" || typeof j?.slogan !== "string" || !Array.isArray(j?.sections)) return null;
    const sections = j.sections.filter((x: any) => READING_KEYS.includes(x?.key) && typeof x?.text === "string" && x.text.trim());
    if (!j.opening.trim() || !j.slogan.trim() || sections.length < 5) return null;
    return { opening: j.opening.trim(), sections: sections.map((x: any) => ({ key: x.key, text: x.text.trim() })), slogan: j.slogan.trim() };
  } catch {
    return null;
  }
}

const ANCHORS: Record<Period, string> = { today: "上午、下午、晚上", tomorrow: "上午、下午、晚上", week: "周初、周中、周末", month: "月初、月中、月末", year: "上半年、下半年、年底" };

const readingSystem = (signName: string, period: Period) => [
  `你是小红书星座博主「白桃星座」的运势作者。根据用户给出的基础运势数据，为${signName}写${PERIOD_NAMES[period]}运势，说辞要和白桃笔记一样生活化。`,
  "1. 开头单独一句点明本周期主题，直接、口语，像「巨蟹座本周做事情最好提前确定先后顺序。」",
  `2. 接着按场景各写一段，顺序：综合、爱情·单身、爱情·有伴侣、学习、工作、财富、健康。每段直接以场景主语起笔（「单身的${signName}，本周…」「有伴侣的${signName}，本周…」「学习方面，本周…」「工作方面，…」「财运方面，…」「健康方面，…」），每段 80-150 字，不用标题和列表。综合段直接展开具体的事，不要把开头那句换个说法再重复一遍。`,
  `3. 每段先预测一两件会发生在读者身上的具体小事，用「你们」称呼读者，再跟一句能直接照做的建议（「别…」「先…」「建议…」）。句式参考：「本周你们手上可能会同时压着好几件事，顾了这头忘了那头」「之前被拖延的补贴、尾款、报销之类的钱会开始有动静能进账了」——只学句式和颗粒度，禁止照抄原句；事件必须贴合本星座本周数据，不同星座、不同段落写不同的事。场景要生活化：临时通知、对接摩擦、聚会冷场、限时折扣凑单、翻到旧聊天记录、久坐熬夜等都可入文，不写「调整心态」「保持积极」这类空话。`,
  `4. 时间锚点（${ANCHORS[period]}）只在有意义的位置自然带一两处，如「好在周末前后，拖着的事能稳步往前推进」「周中沟通任务重」；禁止每段都按「周初…周中…周末…」记流水账。`,
  "5. 星级、指数、吉凶档位是内部参考，禁止出现在文字里（不写「大吉」「小凶」「档位」「四项里两项」），也不提幸运颜色和数字；把倾向消化成事件：顺→什么样的好事有机会推进，不顺→会在哪个环节卡住、怎么避开。忠实数据倾向，不颠倒凶吉，不编造重病、意外、横财等重大事件。",
  "6. 用词口语化，像朋友聊天：岔子、别扭、硬撑、手忙脚乱、摊开讲、旧账没必要再翻这类说法都可以用；健康段点具体部位和日常诱因（久坐→肩颈僵硬、坐骨神经不适，熬夜赶路→心慌气短就多歇一歇）。不写「可能好也可能坏」「见仁见智」这类两可话，不堆砌形容词。",
  "7. 结尾单独一句好运口号，8-14 字对仗短句，措辞贴合本星座本周期主题、每个星座都不同，像「念念不忘，终有回响」「一路摇晃，一路生长」。",
  '只输出 JSON：{"opening":"…","sections":[{"key":"all","text":"…"},{"key":"single","text":"…"},{"key":"couple","text":"…"},{"key":"study","text":"…"},{"key":"work","text":"…"},{"key":"money","text":"…"},{"key":"health","text":"…"}],"slogan":"…"}',
].join("\n");

// 只读缓存：问答上下文复用，不触发生成
export async function cachedReading(sign: string, period: Period): Promise<Reading | null> {
  const [rows] = await database().query<any[]>("SELECT data FROM horoscope_readings WHERE sign = ? AND period = ? AND period_key = ?", [sign, period, periodKey(period)]);
  return rows[0] ? parseJson(rows[0].data) : null;
}

// 缓存优先；过期基于最新基础运势重写；AI 失败回退最近缓存，无缓存返回 null（前端回退原始详解）
export async function getReading(user: UserRow, signSlug: string, period: Period): Promise<Reading | null> {
  const key = periodKey(period);
  const [rows] = await database().query<any[]>("SELECT data, fetched_at FROM horoscope_readings WHERE sign = ? AND period = ? AND period_key = ?", [signSlug, period, key]);
  const row = rows[0];
  if (row && Date.now() - new Date(row.fetched_at).getTime() < TTL_MS[period]) return parseJson(row.data);
  const sign = signBySlug(signSlug)!;
  const { data } = await getFortune(signSlug, period);
  try {
    const out = await gatewayChat(
      { user, appCode: "horoscope", purpose: "text" },
      { messages: [{ role: "system", content: readingSystem(sign.name, period) }, { role: "user", content: fortuneContext(sign, period, data) }], tool_choice: "none", max_tokens: 6000, temperature: 0.8 },
      "deepseek-v4.1-flash-1017",
    );
    const raw = String(out.json.choices?.[0]?.message?.content ?? "");
    const reading = parseReading(raw);
    if (!reading) {
      console.error("星座改写解析失败", raw.slice(0, 200));
      throw new HttpError(502, "READING_PARSE_FAILED");
    }
    await database().query(
      "INSERT INTO horoscope_readings (sign, period, period_key, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), fetched_at = CURRENT_TIMESTAMP",
      [signSlug, period, key, JSON.stringify(reading)],
    );
    return reading;
  } catch (e) {
    if (row) return parseJson(row.data);
    console.error("星座改写失败", e);
    return null;
  }
}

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
  "星级、吉凶档位、幸运颜色和数字是内部参考，不要出现在回答里；把倾向说成具体会发生的事和做法。",
  "解读整个周期运势时按场景分段写 300-500 字，结尾单独一行给一句「好运口号」（如：适度让步，会为你开启更多机遇）；其他提问 100-250 字直接回答。",
  "用「你」称呼，中文，分段自然，不用标题和列表堆砌，不堆砌形容词。涉及医疗、投资、法律等重大决策给倾向性参考并提醒以专业意见为准。",
].join("\n");

// 流式问答：上下文＝星座档案＋当前周期运势＋最近几轮对话；回答结束后落库
export async function askStream(user: UserRow, question: string, period: Period) {
  const signSlug = await getSign(user.id);
  const sign = signSlug ? signBySlug(signSlug) : null;
  if (!sign) throw new HttpError(400, "NO_SIGN", "先选择你的星座");
  const { data } = await getFortune(sign.slug, period);
  const rd = await cachedReading(sign.slug, period).catch(() => null);
  const history = (await listChats(user.id, 60)).filter((m) => m.sign === sign.slug).slice(-8).map((m) => ({ role: m.role, content: m.content }));
  await addChat(user.id, "user", sign.slug, period, question);
  const { stream, model } = await gatewayChatStream(
    { user, appCode: "horoscope", purpose: "text" },
    {
      messages: [
        { role: "system", content: CHAT_SYSTEM },
        { role: "user", content: fortuneContext(sign, period, data) + (rd ? `\n本周期已发布解读：${rd.opening}\n${rd.sections.map((s) => s.text).join("\n")}\n好运口号：${rd.slogan}` : "") },
        ...history,
        { role: "user", content: question },
      ],
      tool_choice: "none", max_tokens: 1200, temperature: 0.7,
    },
    "deepseek-v4.1-flash-1017",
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
