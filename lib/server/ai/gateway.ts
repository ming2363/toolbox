import type { UserRow } from "../users";
import { HttpError } from "../errors";
import { checkQuota, costOf } from "./quota";
import { recordCall } from "./ledger";
import { getUserModels, resolveTargets, type Purpose, type Target } from "./repo";
import { chatCompletion, chatStream, embeddings, imageGeneration, rerank, transcribe, type ChatBody } from "./upstream";
import { parseWav, transcribeVolc, type SocketFactory } from "./volc-asr";
import { isWebSearchActive, mergeWebSearchTool, parseSearchQuery, runWebSearch, WEB_SEARCH_TOOL_NAME, type WebSearchResponse, type WebSearchResultItem } from "./web-search";

type Ctx = { user: UserRow; appCode: string };
type Priced = { inputTokens: number; outputTokens: number; cost?: number };

const MAX_WEB_SEARCH_ROUNDS = 2;

// 可以换模型重试的错误：超时、连不上、上游 5xx、上游 429、上游 401/403（渠道 key 失效）；请求本身有问题（其余 4xx）不换
export function isRetryable(e: unknown): boolean {
  return e instanceof HttpError && (e.code === "UPSTREAM_TIMEOUT" || e.code === "UPSTREAM_ERROR" || e.code === "UPSTREAM_RATE_LIMITED" || e.code === "UPSTREAM_AUTH");
}

const statusOf = (e: unknown) => (e instanceof HttpError && e.code === "UPSTREAM_TIMEOUT" ? "timeout" : "error");
const base = (ctx: Ctx, purpose: Purpose, t: Target, overQuota: boolean) => ({ userId: ctx.user.id, appCode: ctx.appCode, purpose, providerId: t.providerId, model: t.model, overQuota });

// 兼容旧版 search 用途：若未单独配 search 路由，自动落到 text 路由（已内置通用 web_search 工具）
async function resolveChatTargets(purpose: "text" | "vision" | "search", model?: string): Promise<Target[]> {
  if (purpose !== "search") return resolveTargets(purpose, model);
  try {
    return await resolveTargets("search", model);
  } catch (e) {
    if (e instanceof HttpError && e.code === "ROUTE_NOT_CONFIGURED") return resolveTargets("text", model);
    throw e;
  }
}

async function shouldEnableWebSearch(purpose: "text" | "vision" | "search", body: ChatBody): Promise<boolean> {
  if (purpose !== "text" && purpose !== "search") return false;
  if (body.tool_choice === "none") return false;
  return isWebSearchActive();
}

function toolsForRound(callerTools: unknown[] | undefined, withSearch: boolean): unknown[] | undefined {
  const merged = withSearch ? mergeWebSearchTool(callerTools) : (callerTools ?? []);
  return merged.length ? merged : undefined;
}

// 普通用户的文字/视觉/搜索调用只能落在白名单模型上；管理员与其他用途不受限
async function permTargets(ctx: Ctx, purpose: Purpose, model: string | undefined, targets: Target[]): Promise<Target[]> {
  if (ctx.user.role === "admin") return targets;
  if (purpose !== "text" && purpose !== "vision" && purpose !== "search") return targets;
  const list = await getUserModels();
  if (list === null) return targets;
  const allowed = new Set(list);
  if (model && !allowed.has(model)) throw new HttpError(403, "MODEL_NOT_PERMITTED");
  const filtered = targets.filter((t) => allowed.has(t.model));
  if (!filtered.length) throw new HttpError(403, "MODEL_NOT_PERMITTED");
  return filtered;
}

// 统一流程：额度检查 → 按顺序尝试各模型 → 记账（成功或失败都记）。cost 可由调用方指定（按张、按时长），否则按 Token 计
async function run<T>(ctx: Ctx, purpose: Purpose, model: string | undefined, call: (t: Target) => Promise<T & Priced>, targetsOverride?: Target[]) {
  const { overQuota } = await checkQuota(ctx.user);
  const targets = await permTargets(ctx, purpose, model, targetsOverride ?? await resolveTargets(purpose, model));
  let last: unknown;
  for (const t of targets) {
    const started = Date.now();
    try {
      const out = await call(t);
      await recordCall({ ...base(ctx, purpose, t, overQuota), inputTokens: out.inputTokens, outputTokens: out.outputTokens, cost: out.cost ?? costOf(out.inputTokens, out.outputTokens, t.inputPrice, t.outputPrice), durationMs: Date.now() - started, status: "ok" });
      return { ...out, model: t.model };
    } catch (e) {
      await recordCall({ ...base(ctx, purpose, t, overQuota), inputTokens: 0, outputTokens: 0, cost: 0, durationMs: Date.now() - started, status: statusOf(e) });
      last = e;
      if (!isRetryable(e)) throw e;
    }
  }
  throw last;
}

async function chatWithWebSearch(ctx: Ctx, t: Target, body: ChatBody, timeoutMs?: number) {
  let messages = [...body.messages];
  let totalIn = 0;
  let totalOut = 0;
  for (let round = 0; round <= MAX_WEB_SEARCH_ROUNDS; round++) {
    const canSearch = round < MAX_WEB_SEARCH_ROUNDS;
    const hasCallerTools = Boolean(body.tools?.length);
    const tools = canSearch ? toolsForRound(body.tools, true) : hasCallerTools ? body.tools : toolsForRound(body.tools, true);
    const toolChoice = !canSearch && !hasCallerTools ? "none" : body.tool_choice;
    const out = await chatCompletion(t, { ...body, messages, tools, ...(toolChoice !== undefined ? { tool_choice: toolChoice } : {}) }, timeoutMs);
    totalIn += out.inputTokens;
    totalOut += out.outputTokens;
    const msg = out.json.choices?.[0]?.message;
    const calls: Array<{ id: string; type?: string; function?: { name?: string; arguments?: string } }> = msg?.tool_calls ?? [];
    if (!calls.length || round >= MAX_WEB_SEARCH_ROUNDS) {
      return { json: out.json, inputTokens: totalIn, outputTokens: totalOut };
    }
    const allWebSearch = calls.every((c) => c.function?.name === WEB_SEARCH_TOOL_NAME);
    if (!allWebSearch) {
      return { json: out.json, inputTokens: totalIn, outputTokens: totalOut };
    }
    messages = [...messages, { role: "assistant", content: msg.content ?? null, tool_calls: calls }];
    const results = await Promise.all(calls.map((c) => searchResults(ctx, parseSearchQuery(c.function?.arguments ?? ""))));
    for (let i = 0; i < calls.length; i++) {
      messages.push({ role: "tool", tool_call_id: calls[i]!.id, content: JSON.stringify(results[i]) });
    }
  }
  throw new HttpError(502, "UPSTREAM_ERROR");
}

// 可选参数：timeoutMs 单次时限；onlyModels 出错换模型时只在这些模型里换；noSearch 不挂联网搜索
export type ChatOptions = { timeoutMs?: number; onlyModels?: string[]; noSearch?: boolean };

export async function gatewayChat(ctx: Ctx & { purpose: "text" | "vision" | "search" }, body: ChatBody, model?: string, opts: ChatOptions = {}) {
  let targets = await resolveChatTargets(ctx.purpose, model);
  if (opts.onlyModels) targets = targets.filter((t) => opts.onlyModels!.includes(t.model));
  if (!targets.length) throw new HttpError(400, "MODEL_NOT_ALLOWED");
  const searchOn = !opts.noSearch && await shouldEnableWebSearch(ctx.purpose, body);
  return run(ctx, ctx.purpose, model, (t) => (searchOn ? chatWithWebSearch(ctx, t, body, opts.timeoutMs) : chatCompletion(t, body, opts.timeoutMs)), targets);
}

// 流式对话中自动执行 web_search：未触发工具时零缓冲直出；触发纯 web_search 时在网关内部搜索并续流，对调用方透明
function driveStreamWithWebSearch(
  ctx: Ctx,
  t: Target,
  body: ChatBody,
  first: Awaited<ReturnType<typeof chatStream>>,
) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  type Usage = { inputTokens: number; outputTokens: number; status: "ok" | "error" };
  let resolveUsage!: (u: Usage) => void;
  const usage = new Promise<Usage>((r) => (resolveUsage = r));
  let totalIn = 0;
  let totalOut = 0;
  let cancelled = false;
  let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      try {
        let messages = [...body.messages];
        let current = first;
        for (let round = 0; round <= MAX_WEB_SEARCH_ROUNDS; round++) {
          const reader = current.stream.getReader();
          activeReader = reader;
          const toolCalls = new Map<number, { id: string; name: string; arguments: string }>();
          const bufferedToolLines: string[] = [];
          let buf = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() ?? "";
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === "[DONE]") continue;
              let parsed: any;
              try { parsed = JSON.parse(payload); } catch { continue; }
              const choice = parsed.choices?.[0];
              const delta = choice?.delta;
              if (delta?.tool_calls?.length) {
                bufferedToolLines.push(`data: ${payload}\n\n`);
                for (const tc of delta.tool_calls) {
                  const idx = Number(tc.index ?? 0);
                  const prev = toolCalls.get(idx) ?? { id: "", name: "", arguments: "" };
                  toolCalls.set(idx, {
                    id: tc.id || prev.id,
                    name: tc.function?.name || prev.name,
                    arguments: prev.arguments + (tc.function?.arguments ?? ""),
                  });
                }
              } else if (choice?.finish_reason === "tool_calls") {
                bufferedToolLines.push(`data: ${payload}\n\n`);
              } else {
                ctrl.enqueue(enc.encode(`data: ${payload}\n\n`));
              }
            }
          }
          activeReader = null;
          const u = await current.usage;
          totalIn += u.inputTokens;
          totalOut += u.outputTokens;
          if (cancelled) {
            resolveUsage({ inputTokens: totalIn, outputTokens: totalOut, status: "error" });
            return;
          }

          if (!toolCalls.size) {
            ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
            ctrl.close();
            resolveUsage({ inputTokens: totalIn, outputTokens: totalOut, status: u.status });
            return;
          }

          const list = [...toolCalls.values()];
          const allWebSearch = list.every((c) => c.name === WEB_SEARCH_TOOL_NAME);
          if (!allWebSearch) {
            for (const line of bufferedToolLines) ctrl.enqueue(enc.encode(line));
            ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
            ctrl.close();
            resolveUsage({ inputTokens: totalIn, outputTokens: totalOut, status: u.status });
            return;
          }
          if (round >= MAX_WEB_SEARCH_ROUNDS) {
            ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
            ctrl.close();
            resolveUsage({ inputTokens: totalIn, outputTokens: totalOut, status: u.status });
            return;
          }

          // 全是 web_search：网关内部并发搜索，然后用同一模型继续流式回答
          messages = [...messages, {
            role: "assistant",
            content: null,
            tool_calls: list.map((c, idx) => ({ id: c.id || `ws_${round}_${idx}`, type: "function", function: { name: c.name, arguments: c.arguments } })),
          }];
          const results = await Promise.all(list.map((c) => searchResults(ctx, parseSearchQuery(c.arguments))));
          for (let i = 0; i < list.length; i++) {
            messages.push({ role: "tool", tool_call_id: list[i]!.id || `ws_${round}_${i}`, content: JSON.stringify(results[i]) });
          }
          const nextRound = round + 1;
          const canSearchNext = nextRound < MAX_WEB_SEARCH_ROUNDS;
          const hasCallerTools = Boolean(body.tools?.length);
          const nextTools = canSearchNext ? toolsForRound(body.tools, true) : hasCallerTools ? body.tools : toolsForRound(body.tools, true);
          const nextToolChoice = !canSearchNext && !hasCallerTools ? "none" : body.tool_choice;
          current = await chatStream(t, { ...body, messages, tools: nextTools, ...(nextToolChoice !== undefined ? { tool_choice: nextToolChoice } : {}) });
        }
      } catch (e) {
        resolveUsage({ inputTokens: totalIn, outputTokens: totalOut, status: "error" });
        if (!cancelled) ctrl.error(e);
      }
    },
    cancel() {
      cancelled = true;
      resolveUsage({ inputTokens: totalIn, outputTokens: totalOut, status: "error" });
      return activeReader?.cancel();
    },
  });

  return { stream, usage };
}

// 只有 chatStream 本身失败（还没拿到响应体）时才换下一个；拿到流以后不再换
export async function gatewayChatStream(ctx: Ctx & { purpose: "text" | "vision" | "search" }, body: ChatBody, model?: string): Promise<{ stream: ReadableStream<Uint8Array>; model: string }> {
  const { overQuota } = await checkQuota(ctx.user);
  const targets = await permTargets(ctx, ctx.purpose, model, await resolveChatTargets(ctx.purpose, model));
  const searchOn = await shouldEnableWebSearch(ctx.purpose, body);
  const firstBody = searchOn ? { ...body, tools: toolsForRound(body.tools, true) } : body;
  let last: unknown;
  for (const t of targets) {
    const started = Date.now();
    try {
      const upstream = await chatStream(t, firstBody);
      const { stream, usage } = searchOn ? driveStreamWithWebSearch(ctx, t, body, upstream) : upstream;
      // 正常结束记 ok；中途取消或上游断开记 error，仍按已解析到的用量计费
      usage.then((u) => recordCall({ ...base(ctx, ctx.purpose, t, overQuota), inputTokens: u.inputTokens, outputTokens: u.outputTokens, cost: costOf(u.inputTokens, u.outputTokens, t.inputPrice, t.outputPrice), durationMs: Date.now() - started, status: u.status })).catch((e) => console.error("流式记账失败", e));
      return { stream, model: t.model };
    } catch (e) {
      await recordCall({ ...base(ctx, ctx.purpose, t, overQuota), inputTokens: 0, outputTokens: 0, cost: 0, durationMs: Date.now() - started, status: statusOf(e) });
      last = e;
      if (!isRetryable(e)) throw e;
    }
  }
  throw last;
}

export async function gatewayEmbed(ctx: Ctx, inputs: Array<{ text: string } | { image: string }>) {
  const out = await run(ctx, "embedding", undefined, async (t) => { const r = await embeddings(t, inputs); return { ...r, outputTokens: 0 }; });
  return out.vectors;
}

export async function gatewayRerank(ctx: Ctx, query: string, documents: string[], topN: number) {
  const out = await run(ctx, "rerank", undefined, async (t) => { const r = await rerank(t, query, documents, topN); return { ...r, outputTokens: 0 }; });
  return out.results;
}

// 联网搜索结果用精排模型按相关度重排；精排未配置或出错时退回搜索原序
async function searchResults(ctx: Ctx, query: string): Promise<WebSearchResponse> {
  const res = await runWebSearch(query);
  if (res.results.length < 2) return res;
  try {
    const ranked = await gatewayRerank(ctx, query, res.results.map((r) => `${r.title} ${r.snippet}`), res.results.length);
    const ordered = ranked.map((r) => res.results[r.index]).filter((x): x is WebSearchResultItem => Boolean(x));
    if (ordered.length) return { ...res, results: ordered };
  } catch { /* 精排不可用不影响搜索 */ }
  return res;
}

// socket 只在测试里注入假连接
export async function gatewayAsr(ctx: Ctx, audio: Blob, filename: string, opts?: { socket?: SocketFactory }) {
  const out = await run(ctx, "asr", undefined, async (t) => {
    if (t.kind === "volc_asr") {
      const r = await transcribeVolc(t, new Uint8Array(await audio.arrayBuffer()), opts);
      return { text: r.text, inputTokens: 0, outputTokens: 0, cost: (r.seconds / 3600) * t.inputPrice };
    }
    // 健康小助手上传的一律是 16 kHz WAV：按「元/小时」单价和时长计费；解析失败记 0，转写照常进行
    const r = await transcribe(t, audio, filename);
    let cost = 0;
    try { cost = (parseWav(new Uint8Array(await audio.arrayBuffer())).seconds / 3600) * t.inputPrice; } catch { /* 不是合法 WAV：费用记 0 */ }
    return { ...r, inputTokens: 0, outputTokens: 0, cost };
  });
  return out.text;
}

// 图像生成：Token 记 0，费用 = 路由「输入单价」（元 / 张）
export async function gatewayImage(ctx: Ctx, body: Record<string, unknown>, model?: string) {
  const out = await run(ctx, "image", model, async (t) => ({ json: await imageGeneration(t, body), inputTokens: 0, outputTokens: 0, cost: t.inputPrice }));
  return out.json;
}
