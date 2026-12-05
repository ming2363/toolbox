import { database } from "../db";
import { decrypt } from "../crypto/secret-box";
import { HttpError } from "../errors";
import type { ProviderKind, Purpose } from "./repo";

export type RemoteModel = {
  id: string;
  ownedBy: string;
  endpoints: string[];
  purposes: Purpose[];
};

const LIVE_RE = /(?:^|[-_])live(?:$|[-_])|realtime/i;
const IMAGE_RE = /(?:image|flux|dall-e|imagen|sdxl|midjourney|wan\d)/i;
const EMBED_RE = /(?:embed|bge-|e5-)/i;
const RERANK_RE = /rerank/i;
const ASR_RE = /(?:whisper|transcri|asr|sauc)/i;
const VISION_RE = /(?:gemini|qwen|gpt-4|gpt-5|claude|glm-4v|glm-5|kimi|vl|vision|omni)/i;

export function classifyModel(id: string, endpoints: string[] = []): Purpose[] {
  if (LIVE_RE.test(id)) return [];
  if (endpoints.includes("image-generation") || IMAGE_RE.test(id)) return ["image"];
  if (RERANK_RE.test(id)) return ["rerank"];
  if (endpoints.includes("embeddings") || EMBED_RE.test(id)) return ["embedding"];
  if (ASR_RE.test(id)) return ["asr"];
  const purposes: Purpose[] = ["text"];
  if (VISION_RE.test(id)) purposes.push("vision");
  return purposes;
}

export async function fetchProviderModels(providerId: number, fetchImpl: typeof fetch = fetch): Promise<RemoteModel[]> {
  const [rows] = await database().query<any[]>(
    "SELECT id, kind, base_url, api_key_enc, models FROM ai_providers WHERE id = ?",
    [providerId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "NOT_FOUND");
  const kind = row.kind as ProviderKind;
  const fallbackModels: string[] = typeof row.models === "string" ? JSON.parse(row.models) : (row.models ?? []);

  if (kind === "volc_asr") {
    return fallbackModels.map((id) => ({ id, ownedBy: "volc", endpoints: [], purposes: ["asr"] }));
  }

  const baseUrl = String(row.base_url).replace(/\/+$/, "");
  const apiKey = decrypt(row.api_key_enc);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  let rawModels: Array<{ id: string; owned_by?: string; supported_endpoint_types?: string[] }> = [];
  try {
    const res = await fetchImpl(`${baseUrl}/models`, {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new HttpError(502, "UPSTREAM_MODELS_FAILED");
    const json = (await res.json()) as { data?: Array<{ id: string; owned_by?: string; supported_endpoint_types?: string[] }> };
    rawModels = (json.data ?? []).filter((m) => typeof m?.id === "string" && m.id.trim().length > 0);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "UPSTREAM_MODELS_FAILED");
  } finally {
    clearTimeout(timer);
  }

  // 尝试读取 New API 的 /api/pricing 元数据以准确区分 image-generation 等端点类型（非 New API 时静默忽略）
  const pricingEndpoints = new Map<string, string[]>();
  try {
    const origin = new URL(baseUrl).origin;
    const pCtrl = new AbortController();
    const pTimer = setTimeout(() => pCtrl.abort(), 4_000);
    try {
      const pr = await fetchImpl(`${origin}/api/pricing`, { signal: pCtrl.signal });
      if (pr.ok) {
        const pj = (await pr.json()) as { data?: Array<{ model_name?: string; supported_endpoint_types?: string[] }> };
        for (const item of pj.data ?? []) {
          if (item.model_name && Array.isArray(item.supported_endpoint_types)) {
            pricingEndpoints.set(item.model_name, item.supported_endpoint_types);
          }
        }
      }
    } finally {
      clearTimeout(pTimer);
    }
  } catch { /* 非 New API 或无此端点时忽略 */ }

  const list: RemoteModel[] = rawModels.map((m) => {
    const ep = [...new Set([...(m.supported_endpoint_types ?? []), ...(pricingEndpoints.get(m.id) ?? [])])];
    return {
      id: m.id,
      ownedBy: m.owned_by ?? "",
      endpoints: ep,
      purposes: classifyModel(m.id, ep),
    };
  }).sort((a, b) => a.id.localeCompare(b.id));

  // 顺手刷新供应商表里缓存的模型列表
  if (list.length) {
    await database().query("UPDATE ai_providers SET models = ? WHERE id = ?", [JSON.stringify(list.map((m) => m.id)), providerId]);
  }
  return list;
}
