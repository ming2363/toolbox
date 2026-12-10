import { afterEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createProvider, createRoute } from "@/lib/server/ai/repo";
import { gatewayChatStream } from "@/lib/server/ai/gateway";
import { database } from "@/lib/server/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { chatCompletion, chatStream, embeddings, rerank } from "@/lib/server/ai/upstream";

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; vi.useRealTimers(); });

describe("上游客户端", () => {
  it("流式：上游中途断开，仍以 error 记账并保留已解析到的用量", async () => {
    await resetDb();
    const f = await startFakeUpstream({
      "/chat/completions": () => ({ raw: (res) => {
        res.statusCode = 200; res.setHeader("content-type", "text/event-stream");
        res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 9, completion_tokens: 4 } })}\n\n`);
        res.write("data: half", () => setTimeout(() => res.destroy(), 50));
      } }),
    });
    close = f.close;
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const p = await createProvider({ name: "假", baseUrl: f.url, apiKey: "k", models: ["m"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 2 });
    const { stream } = await gatewayChatStream({ user: u, appCode: "health", purpose: "text" }, { messages: [] });
    await new Response(stream).text().catch(() => null);
    let rows: any[] = [];
    for (let i = 0; i < 20 && !rows.length; i++) { await new Promise((r) => setTimeout(r, 50)); [rows] = await database().query<any[]>("SELECT input_tokens, output_tokens, status FROM ai_calls"); }
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ input_tokens: 9, output_tokens: 4, status: "error" });
  });

  it("chat：带 Bearer Key，返回用量", async () => {
    const f = await startFakeUpstream({ "/chat/completions": () => ({ json: { choices: [{ message: { content: "好" } }], usage: { prompt_tokens: 12, completion_tokens: 3 } } }) });
    close = f.close;
    const r = await chatCompletion({ baseUrl: f.url, apiKey: "sk-x", model: "m" }, { messages: [{ role: "user", content: "hi" }] });
    expect(r.json.choices[0].message.content).toBe("好");
    expect([r.inputTokens, r.outputTokens]).toEqual([12, 3]);
    expect(f.calls[0]!.auth).toBe("Bearer sk-x");
    expect(f.calls[0]!.body.model).toBe("m");
  });

  it("流式：调用方中途取消，以 error 记账", async () => {
    await resetDb();
    const f = await startFakeUpstream({ "/chat/completions": () => ({ sse: [JSON.stringify({ choices: [{ delta: { content: "你" } }] }), JSON.stringify({ choices: [], usage: { prompt_tokens: 3, completion_tokens: 1 } })] }) });
    close = f.close;
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const p = await createProvider({ name: "假", baseUrl: f.url, apiKey: "k", models: ["m"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 2 });
    const { stream } = await gatewayChatStream({ user: u, appCode: "health", purpose: "text" }, { messages: [] });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    let rows: any[] = [];
    for (let i = 0; i < 20 && !rows.length; i++) { await new Promise((r) => setTimeout(r, 50)); [rows] = await database().query<any[]>("SELECT status FROM ai_calls"); }
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("error");
  });

  it("chat 上游 500 抛 UPSTREAM_ERROR", async () => {
    const f = await startFakeUpstream({ "/chat/completions": () => ({ status: 500, json: {} }) });
    close = f.close;
    await expect(chatCompletion({ baseUrl: f.url, apiKey: "k", model: "m" }, { messages: [] })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("流式：原样转发并解析末尾用量", async () => {
    const f = await startFakeUpstream({
      "/chat/completions": () => ({ sse: [
        JSON.stringify({ choices: [{ delta: { content: "你" } }] }),
        JSON.stringify({ choices: [{ delta: { content: "好" } }] }),
        JSON.stringify({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 2 } }),
      ] }),
    });
    close = f.close;
    const { stream, usage } = await chatStream({ baseUrl: f.url, apiKey: "k", model: "m" }, { messages: [] });
    const text = await new Response(stream).text();
    expect(text).toContain('"content":"你"');
    expect(await usage).toEqual({ inputTokens: 7, outputTokens: 2, status: "ok" });
    expect(f.calls[0]!.body.stream_options).toEqual({ include_usage: true });
  });

  it("向量与精排", async () => {
    const f = await startFakeUpstream({
      "/embeddings": (b) => ({ json: { data: b.input.map((_: unknown, i: number) => ({ embedding: [i, 1] })), usage: { total_tokens: 5 } } }),
      "/rerank": () => ({ json: { results: [{ index: 1, relevance_score: 0.9 }, { index: 0, relevance_score: 0.2 }], usage: { total_tokens: 8 } } }),
    });
    close = f.close;
    const e = await embeddings({ baseUrl: f.url, apiKey: "k", model: "clip" }, [{ text: "粥" }, { image: "data:image/jpeg;base64,AAA" }]);
    expect(e.vectors).toEqual([[0, 1], [1, 1]]);
    expect(f.calls[0]!.body.input[0]).toEqual({ type: "text", text: "粥" });
    expect(f.calls[0]!.body.input[1]).toEqual({ type: "image_url", image_url: { url: "data:image/jpeg;base64,AAA" } });
    const r = await rerank({ baseUrl: f.url, apiKey: "k", model: "rr" }, "q", ["a", "b"], 2);
    expect(r.results[0]).toEqual({ index: 1, score: 0.9 });
  });
});
