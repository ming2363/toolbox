import type { UserRow } from "../users";
import { HttpError } from "../errors";
import { checkQuota, costOf } from "./quota";
import { recordCall } from "./ledger";
import { resolveTargets, type Purpose, type Target } from "./repo";
import { chatCompletion, chatStream, embeddings, imageGeneration, rerank, transcribe, type ChatBody } from "./upstream";
import { parseWav, transcribeVolc, type SocketFactory } from "./volc-asr";

type Ctx = { user: UserRow; appCode: string };
type Priced = { inputTokens: number; outputTokens: number; cost?: number };

// 可以换模型重试的错误：超时、连不上、上游 5xx、上游 429；请求本身有问题（4xx）不换
export function isRetryable(e: unknown): boolean {
  return e instanceof HttpError && (e.code === "UPSTREAM_TIMEOUT" || e.code === "UPSTREAM_ERROR" || e.code === "UPSTREAM_RATE_LIMITED");
}

const statusOf = (e: unknown) => (e instanceof HttpError && e.code === "UPSTREAM_TIMEOUT" ? "timeout" : "error");
const base = (ctx: Ctx, purpose: Purpose, t: Target, overQuota: boolean) => ({ userId: ctx.user.id, appCode: ctx.appCode, purpose, providerId: t.providerId, model: t.model, overQuota });

// 统一流程：额度检查 → 按顺序尝试各模型 → 记账（成功或失败都记）。cost 可由调用方指定（按张、按时长），否则按 Token 计
async function run<T>(ctx: Ctx, purpose: Purpose, model: string | undefined, call: (t: Target) => Promise<T & Priced>) {
  const { overQuota } = await checkQuota(ctx.user);
  const targets = await resolveTargets(purpose, model);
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

export function gatewayChat(ctx: Ctx & { purpose: "text" | "vision" | "search" }, body: ChatBody, model?: string) {
  return run(ctx, ctx.purpose, model, (t) => chatCompletion(t, body));
}

// 只有 chatStream 本身失败（还没拿到响应体）时才换下一个；拿到流以后不再换
export async function gatewayChatStream(ctx: Ctx & { purpose: "text" | "vision" | "search" }, body: ChatBody, model?: string): Promise<{ stream: ReadableStream<Uint8Array>; model: string }> {
  const { overQuota } = await checkQuota(ctx.user);
  const targets = await resolveTargets(ctx.purpose, model);
  let last: unknown;
  for (const t of targets) {
    const started = Date.now();
    try {
      const { stream, usage } = await chatStream(t, body);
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
