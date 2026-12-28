import { HttpError } from "../errors";

export type Target = { baseUrl: string; apiKey: string; model: string };
export type ChatBody = { messages: unknown[]; tools?: unknown[]; tool_choice?: unknown; response_format?: unknown; max_tokens?: number; temperature?: number; extra?: { enable_thinking?: boolean; thinking_budget?: number; reasoning_effort?: "low" | "medium" | "high" | "max"; thinking?: { type: "enabled" | "disabled" } } };
const TIMEOUT_MS = 60_000;

async function post(t: Target, path: string, init: { json?: unknown; form?: FormData }, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${t.baseUrl}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${t.apiKey}`, ...(init.json ? { "content-type": "application/json" } : {}) },
      body: init.json ? JSON.stringify(init.json) : init.form,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.error("上游返回错误", path, res.status, (await res.text()).slice(0, 300));
      // 429 留给全站上限；401/403 是渠道 key 失效，可换模型重试；其余 4xx 是请求本身的问题，不换
      throw new HttpError(502, res.status === 429 ? "UPSTREAM_RATE_LIMITED" : res.status === 401 || res.status === 403 ? "UPSTREAM_AUTH" : res.status >= 400 && res.status < 500 && res.status !== 408 ? "UPSTREAM_BAD_REQUEST" : "UPSTREAM_ERROR");
    }
    return res;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if ((e as Error).name === "AbortError") throw new HttpError(504, "UPSTREAM_TIMEOUT");
    throw new HttpError(502, "UPSTREAM_ERROR");
  } finally {
    clearTimeout(timer);
  }
}

// extra（深度思考等参数）展开到上游请求体顶层；对 Gemini 系列把 enable_thinking=false 映射为 reasoning_effort="none" 并保底 max_tokens
const payloadOf = (t: Target, body: ChatBody) => {
  const { extra, ...rest } = body;
  const isGemini = /^gemini-/i.test(t.model);
  const adapted: Record<string, unknown> = { ...(extra ?? {}) };
  if (isGemini && adapted.enable_thinking === false && !adapted.reasoning_effort) {
    adapted.reasoning_effort = "none";
  }
  const out: Record<string, unknown> = { ...rest, ...adapted, model: t.model };
  if (isGemini && typeof out.max_tokens === "number" && out.max_tokens < 4096) {
    out.max_tokens = 4096;
  }
  return out;
};

export async function chatCompletion(t: Target, body: ChatBody, timeoutMs = TIMEOUT_MS) {
  const json: any = await (await post(t, "/chat/completions", { json: payloadOf(t, body) }, timeoutMs)).json();
  return { json, inputTokens: json.usage?.prompt_tokens ?? 0, outputTokens: json.usage?.completion_tokens ?? 0 };
}

// 流式：把上游 SSE 原样转给调用方，同时在旁路解析最后的 usage。
// usage 在三种情况下都会 resolve：正常结束（ok）、被取消、上游出错（后两者 status 为 error，用量取已解析到的值）
export async function chatStream(t: Target, body: ChatBody) {
  const res = await post(t, "/chat/completions", { json: { ...payloadOf(t, body), stream: true, stream_options: { include_usage: true } } });
  type Usage = { inputTokens: number; outputTokens: number; status: "ok" | "error" };
  let resolveUsage!: (u: Usage) => void;
  const usage = new Promise<Usage>((r) => (resolveUsage = r));
  let buf = "";
  let found = { inputTokens: 0, outputTokens: 0 };
  const decoder = new TextDecoder();
  const parse = (chunk: Uint8Array) => {
      buf += decoder.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const data = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (!data || data === "[DONE]") continue;
        try {
          const u = JSON.parse(data).usage;
          if (u) found = { inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0 };
        } catch { /* 非 JSON 行忽略 */ }
      }
  };
  const reader = res.body!.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      try {
        const { done, value } = await reader.read();
        if (done) { ctrl.close(); resolveUsage({ ...found, status: "ok" }); return; }
        parse(value);
        ctrl.enqueue(value);
      } catch (e) {
        resolveUsage({ ...found, status: "error" });
        ctrl.error(e);
      }
    },
    cancel() {
      resolveUsage({ ...found, status: "error" });
      return reader.cancel();
    },
  });
  return { stream, usage };
}

export async function embeddings(t: Target, inputs: Array<{ text: string } | { image: string }>) {
  // new-api 多模态向量只认 OpenAI 式 image_url，发 {type:"image"} 会被 convert_request_failed 拒绝
  const items = inputs.map((x) => ("text" in x ? { type: "text", text: x.text } : { type: "image_url", image_url: { url: x.image } }));
  const json: any = await (await post(t, "/embeddings", { json: { model: t.model, input: items } })).json();
  return { vectors: (json.data as Array<{ embedding: number[] }>).map((d) => d.embedding), inputTokens: json.usage?.total_tokens ?? 0 };
}

export async function rerank(t: Target, query: string, documents: string[], topN: number) {
  const json: any = await (await post(t, "/rerank", { json: { model: t.model, query, documents, top_n: topN } })).json();
  return {
    results: (json.results as Array<{ index: number; relevance_score: number }>).map((r) => ({ index: r.index, score: r.relevance_score })),
    inputTokens: json.usage?.total_tokens ?? 0,
  };
}

export async function transcribe(t: Target, audio: Blob, filename: string) {
  const form = new FormData();
  form.set("model", t.model);
  form.set("file", audio, filename);
  const json: any = await (await post(t, "/audio/transcriptions", { form })).json();
  return { text: String(json.text ?? "") };
}

// 图像生成：标准 /images/generations，请求体原样透传，只注入模型名
export async function imageGeneration(t: Target, body: Record<string, unknown>) {
  const res = await post(t, "/images/generations", { json: { ...body, model: t.model } }, 120_000);
  return res.json();
}
