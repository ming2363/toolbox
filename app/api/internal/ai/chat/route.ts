import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayChat, gatewayChatStream } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  userId: z.number().int().positive(),
  purpose: z.enum(["text", "vision", "search"]),
  model: z.string().min(1).max(128).optional(),
  messages: z.array(z.unknown()),
  tools: z.array(z.unknown()).optional(),
  tool_choice: z.unknown().optional(),
  responseFormat: z.enum(["json", "text"]).default("text"),
  maxTokens: z.number().int().positive().max(131072).optional(),
  stream: z.boolean().default(false),
  temperature: z.number().min(0).max(2).optional(),
  timeoutMs: z.number().int().min(1000).max(120000).optional(), // 单次时限，仅非流式
  strictModel: z.boolean().default(false), // 只用指定的模型，出错也不换别的；必须带 model，仅非流式
  webSearch: z.boolean().default(true), // 关掉后不挂联网搜索，仅非流式
  extra: z.object({
    enable_thinking: z.boolean().optional(), thinking_budget: z.number().int().positive().max(65536).optional(),
    reasoning_effort: z.enum(["low", "medium", "high", "max"]).optional(), thinking: z.object({ type: z.enum(["enabled", "disabled"]) }).strict().optional(),
  }).strict().optional(),
}).refine((b) => !b.strictModel || (!!b.model && !b.stream));

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    const body = {
      messages: p.data.messages, tools: p.data.tools, tool_choice: p.data.tool_choice, max_tokens: p.data.maxTokens, temperature: p.data.temperature, extra: p.data.extra,
      ...(p.data.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
    };
    const ctx = { user, appCode, purpose: p.data.purpose };
    if (p.data.stream) {
      const { stream, model } = await gatewayChatStream(ctx, body, p.data.model);
      return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", "x-ai-model": model } });
    }
    const out = await gatewayChat(ctx, body, p.data.model, {
      timeoutMs: p.data.timeoutMs, noSearch: !p.data.webSearch, onlyModels: p.data.strictModel && p.data.model ? [p.data.model] : undefined,
    });
    const msg = out.json.choices?.[0]?.message ?? {};
    return json({ content: msg.content ?? "", toolCalls: msg.tool_calls ?? [], usage: { inputTokens: out.inputTokens, outputTokens: out.outputTokens }, model: out.model });
  } catch (e) {
    return errorResponse(e);
  }
}
