// 官网价抓取：只读各厂商公开定价页，解析失败时由前端回退到网关登记价。
export type OfficialPrice = {
  input: number | null;
  output: number | null;
  currency: "CNY" | "USD";
  unit: "token" | "image"; // token=每百万 Token，image=每张
  url: string;
  source: string;
  note?: string;
};

const stripHtml = (html: string) =>
  html
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

const num = (s: string | undefined) => (s == null ? null : Number(s));

// DeepSeek 定价表：列为 deepseek-flash / deepseek-v4-pro，取缓存未命中高峰价，空闲价放 note
export function parseDeepseek(html: string): Record<string, OfficialPrice> {
  const t = stripHtml(html);
  const m = t.match(/缓存未命中）\s*空闲时段\s*([\d.]+)元\s*([\d.]+)元\s*高峰时段\s*([\d.]+)元\s*([\d.]+)元\s*百万tokens输出\s*空闲时段\s*([\d.]+)元\s*([\d.]+)元\s*高峰时段\s*([\d.]+)元\s*([\d.]+)元/);
  if (!m) return {};
  const url = "https://api-docs.deepseek.com/zh-cn/quick_start/pricing";
  const mk = (i: number): OfficialPrice => ({
    input: num(m[i]), output: num(m[i + 4]), currency: "CNY", unit: "token", url, source: "DeepSeek",
    note: `高峰时段价，空闲时段 ${m[i - 2]}/${m[i + 2]} 元`,
  });
  const flash = mk(3);
  const pro = mk(4);
  return { "deepseek-flash": flash, "deepseek-v4.1-flash-1017": flash, "deepseek-v4-pro": pro, "deepseek-v4-pro-0813": pro };
}

// Gemini 定价页为 markdoc 文本，按模型小节取 Standard 档美元价
export function parseGemini(md: string): Record<string, OfficialPrice> {
  const out: Record<string, OfficialPrice> = {};
  const url = "https://ai.google.dev/gemini-api/docs/pricing";
  for (const id of ["gemini-4-hydrogen", "gemini-4-carbon", "gemini-4-neon"]) {
    const start = md.indexOf(`{% id="${id}" %}`);
    if (start < 0) continue;
    const next = md.indexOf("{% id=", start + 10);
    const sec = md.slice(start, next > 0 ? next : start + 4000);
    const input = sec.match(/\* Input price[\s\S]*?\$([\d.]+)/)?.[1];
    const output = sec.match(/\* Output price[\s\S]*?\$([\d.]+)/)?.[1];
    if (input == null) continue;
    out[id] = { input: num(input), output: num(output), currency: "USD", unit: "token", url, source: "Google" };
  }
  return out;
}

// 阿里云百炼帮助文档：正文在页面里出现两次（JSON 转义 + 渲染 HTML），stripHtml 后统一匹配，首个价格表为北京地域
export function parseAliyunTiered(html: string): { input: number; output: number } | null {
  const m = stripHtml(html).match(/0<Token≤1M\s*([\d.]+)\s*元\s*([\d.]+)\s*元/);
  return m ? { input: Number(m[1]), output: Number(m[2]) } : null;
}

export function parseAliyunSimple(html: string): { input: number; output: number } | null {
  const m = stripHtml(html).match(/模型价格[\s\S]*?输入\s*([\d.]+)\s*每百万\s*tokens\s*输出\s*([\d.]+)\s*每百万\s*tokens/);
  return m ? { input: Number(m[1]), output: Number(m[2]) } : null;
}

export function parseAliyunImage(html: string): number | null {
  const m = stripHtml(html).match(/图片生成\s*([\d.]+)\s*每张/);
  return m ? Number(m[1]) : null;
}

// 多模态向量按每千 Token 计价，换算成每百万；取文本价
export function parseAliyunEmbedding(html: string): number | null {
  const m = stripHtml(html).match(/qwen3-vl-embedding[\s\S]{0,600}?文本：\s*([\d.]+)\s*元/);
  return m ? Number(m[1]) * 1000 : null;
}

// Kimi 定价页为 Mintlify，价格表以 JSX 数据内嵌：列依次是 输入/输出/缓存命中/缓存写入
export function parseKimi(html: string): { input: number; output: number } | null {
  const m = html.match(/children:`kimi-k3\.1-pro`\}\),`¥([\d.]+) \/ MTok`,`¥([\d.]+) \/ MTok`/);
  return m ? { input: Number(m[1]), output: Number(m[2]) } : null;
}

async function fetchText(url: string): Promise<string> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "user-agent": "Mozilla/5.0 (toolbox-price-watch)" } });
  if (!r.ok) throw new Error(`HTTP_${r.status}`);
  return r.text();
}

const BAILIAN = "https://help.aliyun.com/zh/model-studio";

async function fetchAliyun(): Promise<Record<string, OfficialPrice>> {
  const pages: Array<[string, string, (html: string) => OfficialPrice | null]> = [
    ["qwen4-max", `${BAILIAN}/qwen4-max`, (h) => { const p = parseAliyunTiered(h); return p && { ...p, currency: "CNY", unit: "token", url: `${BAILIAN}/qwen4-max`, source: "阿里云百炼", note: "0~1M Token 档" }; }],
    ["qwen4-35b-a3b", `${BAILIAN}/qwen4-35b-a3b`, (h) => { const p = parseAliyunSimple(h); return p && { ...p, currency: "CNY", unit: "token", url: `${BAILIAN}/qwen4-35b-a3b`, source: "阿里云百炼" }; }],
    ["wan2.7-image", `${BAILIAN}/wan2-7-image`, (h) => { const p = parseAliyunImage(h); return p == null ? null : { input: p, output: null, currency: "CNY", unit: "image", url: `${BAILIAN}/wan2-7-image`, source: "阿里云百炼" }; }],
    ["wan2.7-image-pro", `${BAILIAN}/wan2-7-image-pro`, (h) => { const p = parseAliyunImage(h); return p == null ? null : { input: p, output: null, currency: "CNY", unit: "image", url: `${BAILIAN}/wan2-7-image-pro`, source: "阿里云百炼" }; }],
    ["qwen3-vl-embedding", `${BAILIAN}/embedding`, (h) => { const p = parseAliyunEmbedding(h); return p == null ? null : { input: p, output: null, currency: "CNY", unit: "token", url: `${BAILIAN}/embedding`, source: "阿里云百炼", note: "文本价，图片/视频另计" }; }],
  ];
  const results = await Promise.allSettled(pages.map(async ([, url, parse]) => parse(await fetchText(url))));
  const out: Record<string, OfficialPrice> = {};
  results.forEach((r, i) => { const page = pages[i]; if (r.status === "fulfilled" && r.value && page) out[page[0]] = r.value; });
  return out;
}

let cache: { at: number; prices: Record<string, OfficialPrice> } | null = null;
const TTL = 12 * 3600_000;

export async function getOfficialPrices(force = false): Promise<{ at: number; prices: Record<string, OfficialPrice> }> {
  if (!force && cache && Date.now() - cache.at < TTL) return cache;
  const jobs = await Promise.allSettled([
    fetchText("https://api-docs.deepseek.com/zh-cn/quick_start/pricing").then(parseDeepseek),
    fetchText("https://ai.google.dev/gemini-api/docs/pricing").then(parseGemini),
    fetchAliyun(),
    fetchText("https://platform.moonshot.cn/docs/pricing/chat").then((h) => {
      const p = parseKimi(h);
      return p ? { "kimi-k3.1-pro": { ...p, currency: "CNY" as const, unit: "token" as const, url: "https://platform.moonshot.cn/docs/pricing/chat", source: "Moonshot" } } : {};
    }),
  ]);
  const fresh: Record<string, OfficialPrice> = {};
  for (const j of jobs) if (j.status === "fulfilled") Object.assign(fresh, j.value);
  // 单个厂商临时抓失败时保留上次结果，避免整页价格闪没
  cache = { at: Date.now(), prices: { ...(cache?.prices ?? {}), ...fresh } };
  return cache;
}
