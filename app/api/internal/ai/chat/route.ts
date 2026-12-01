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
  extra: z.object({ enable_thinking: z.boolean().optional(), reasoning_effort: z.enum(["low", "medium", "high", "max"]).optional() }).strict().optional(),
});

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    const body = {
      messages: p.data.messages, tools: p.data.tools, tool_choice: p.data.tool_choice, max_tokens: p.data.maxTokens, extra: p.data.extra,
      ...(p.data.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
    };
    const ctx = { user, appCode, purpose: p.data.purpose };
    if (p.data.stream) {
      const { stream, model } = await gatewayChatStream(ctx, body, p.data.model);
      return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", "x-ai-model": model } });
    }
    const out = await gatewayChat(ctx, body, p.data.model);
    const msg = out.json.choices?.[0]?.message ?? {};
    return json({ content: msg.content ?? "", toolCalls: msg.tool_calls ?? [], usage: { inputTokens: out.inputTokens, outputTokens: out.outputTokens }, model: out.model });
  } catch (e) {
    return errorResponse(e);
  }
}
