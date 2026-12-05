import { env } from "../env";
import { getSetting } from "./repo";

export const WEB_SEARCH_TOOL_NAME = "web_search";

export const WEB_SEARCH_TOOL = {
  type: "function",
  function: {
    name: WEB_SEARCH_TOOL_NAME,
    description: "联网搜索最新信息、品牌食品营养热量、实时资讯或不确定事实；仅在需要外部实时或未知资料时调用。",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "简明准确的搜索关键词" },
      },
      required: ["query"],
    },
  },
};

export function isWebSearchConfigured(): boolean {
  return env().SEARXNG_URL.trim().length > 0;
}

export async function isWebSearchActive(): Promise<boolean> {
  if (!isWebSearchConfigured()) return false;
  return (await getSetting("web_search_enabled")) !== 0;
}

export function mergeWebSearchTool(tools?: unknown[]): unknown[] {
  const list = Array.isArray(tools) ? tools : [];
  const exists = list.some((t: any) => t?.function?.name === WEB_SEARCH_TOOL_NAME);
  return exists ? list : [...list, WEB_SEARCH_TOOL];
}

export function parseSearchQuery(rawArgs: string): string {
  try {
    const obj = JSON.parse(rawArgs || "{}");
    if (typeof obj?.query === "string" && obj.query.trim()) return obj.query.trim();
  } catch { /* 非标准 JSON 退回原文 */ }
  return rawArgs.trim().slice(0, 120);
}

export type WebSearchResultItem = { title: string; snippet: string; url: string };
export type WebSearchResponse = { query: string; results: WebSearchResultItem[]; error?: string };

export async function runWebSearch(query: string, fetchImpl: typeof fetch = fetch): Promise<WebSearchResponse> {
  const q = query.trim();
  if (!q) return { query: "", results: [], error: "搜索关键词为空" };
  const base = env().SEARXNG_URL.trim().replace(/\/+$/, "");
  if (!base) return { query: q, results: [], error: "未配置搜索引擎" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);
  try {
    const url = `${base}/search?q=${encodeURIComponent(q)}&format=json&language=zh-CN`;
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) return { query: q, results: [], error: `搜索服务返回 ${res.status}` };
    const data = (await res.json()) as { results?: Array<{ title?: string; content?: string; url?: string }> };
    const results = (data.results ?? []).slice(0, 5).map((r) => ({
      title: String(r.title ?? "").slice(0, 120),
      snippet: String(r.content ?? "").replace(/\s+/g, " ").trim().slice(0, 220),
      url: String(r.url ?? ""),
    }));
    return { query: q, results };
  } catch {
    return { query: q, results: [], error: "联网搜索暂时不可用" };
  } finally {
    clearTimeout(timer);
  }
}
