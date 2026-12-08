import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createProvider, createRoute, setSetting } from "@/lib/server/ai/repo";
import { gatewayChat, gatewayChatStream } from "@/lib/server/ai/gateway";
import { recordCall } from "@/lib/server/ai/ledger";
import { chatCompletion } from "@/lib/server/ai/upstream";
import { database } from "@/lib/server/db";
import { POST as chat } from "@/app/api/internal/ai/chat/route";
import { listApps, resetAppSecret } from "@/lib/server/apps";

let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let secret = "";
const post = (body: unknown) => new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret }, body: JSON.stringify(body) });
const ok = (text: string) => ({ json: { choices: [{ message: { content: text } }], usage: { prompt_tokens: 10, completion_tokens: 5 } } });
const calls = async () => (await database().query<any[]>("SELECT model, status, over_quota FROM ai_calls ORDER BY id"))[0];

beforeEach(async () => {
  await resetDb();
  secret = await resetAppSecret((await listApps()).find((a) => a.code === "health")!.id);
});
afterEach(() => fake?.close());

describe("软额度", () => {
  it("个人超额照常返回结果，账本标记 over_quota", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    fake = await startFakeUpstream({ "/chat/completions": () => ok("好") });
    const p = await createProvider({ name: "p", baseUrl: fake.url, apiKey: "k", models: ["m"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 1 });
    await database().query("UPDATE users SET daily_token_limit = 10 WHERE id = ?", [u.id]);
    await recordCall({ userId: u.id, appCode: "health", purpose: "text", providerId: p.id, model: "m", inputTokens: 20, outputTokens: 0, cost: 0, durationMs: 1, status: "ok", overQuota: false });
    const out = await gatewayChat({ user: { ...u, daily_token_limit: 10 }, appCode: "health", purpose: "text" }, { messages: [] });
    expect(out.json.choices[0].message.content).toBe("好");
    const rows = await calls();
    expect(rows.at(-1)).toMatchObject({ status: "ok", over_quota: 1 });
  });

  it("全站上限时 429，管理员不受影响", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    const a = await createUser({ username: "ad", password: "secret123", nickname: "a", role: "admin" });
    fake = await startFakeUpstream({ "/chat/completions": () => ok("好") });
    const p = await createProvider({ name: "p", baseUrl: fake.url, apiKey: "k", models: ["m"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 1 });
    await setSetting("global_daily_cost_cap", 1);
    await recordCall({ userId: a.id, appCode: "health", purpose: "text", providerId: p.id, model: "m", inputTokens: 0, outputTokens: 0, cost: 2, durationMs: 1, status: "ok", overQuota: false });
    await expect(gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] })).rejects.toMatchObject({ code: "GLOBAL_BUDGET_EXCEEDED" });
    expect(fake.calls.length).toBe(0);
    await expect(gatewayChat({ user: a, appCode: "health", purpose: "text" }, { messages: [] })).resolves.toBeDefined();
  });

  it("个人超额不再返回 USER_QUOTA_EXCEEDED，接口里也查不到这个错误码", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    fake = await startFakeUpstream({ "/chat/completions": () => ok("好") });
    const p = await createProvider({ name: "p", baseUrl: fake.url, apiKey: "k", models: ["m"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 1 });
    await database().query("UPDATE users SET daily_token_limit = 0 WHERE id = ?", [u.id]);
    expect((await chat(post({ userId: u.id, purpose: "text", messages: [] }))).status).toBe(200);
  });
});

describe("自动换模型", () => {
  async function twoModels(handler: (body: any) => { status?: number; json?: unknown; sse?: string[] }) {
    fake = await startFakeUpstream({ "/chat/completions": handler });
    const p = await createProvider({ name: "p", baseUrl: fake.url, apiKey: "k", models: ["a", "b"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "a", inputPrice: 1, outputPrice: 1 });
    await createRoute({ purpose: "text", providerId: p.id, model: "b", inputPrice: 1, outputPrice: 1 });
  }

  it("第一个模型超时、第二个成功：返回第二个，账本两条", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await twoModels((b) => (b.model === "a" ? { status: 500, json: { error: "bad" } } : ok("b 的回答")));
    const out = await gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] });
    expect(out.model).toBe("b");
    const rows = await calls();
    expect(rows.map((r) => [r.model, r.status])).toEqual([["a", "error"], ["b", "ok"]]);
  });

  it("上游 429 抛 UPSTREAM_RATE_LIMITED", async () => {
    const f = await startFakeUpstream({ "/chat/completions": () => ({ status: 429, json: {} }) });
    await expect(chatCompletion({ baseUrl: f.url, apiKey: "k", model: "m" }, { messages: [] })).rejects.toMatchObject({ code: "UPSTREAM_RATE_LIMITED" });
    await f.close();
  });

  it("上游 429 也换模型", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await twoModels((b) => (b.model === "a" ? { status: 429, json: {} } : ok("b")));
    const out = await gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] });
    expect(out.model).toBe("b");
  });

  it("上游 401/403（key 失效）也换模型", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await twoModels((b) => (b.model === "a" ? { status: 401, json: { error: "key disabled" } } : ok("b")));
    const out = await gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] });
    expect(out.model).toBe("b");
    expect((await calls()).map((r) => [r.model, r.status])).toEqual([["a", "error"], ["b", "ok"]]);
    fake.close();
    fake = await startFakeUpstream({ "/chat/completions": () => ({ status: 403, json: {} }) });
    await expect(chatCompletion({ baseUrl: fake.url, apiKey: "k", model: "m" }, { messages: [] })).rejects.toMatchObject({ status: 502, code: "UPSTREAM_AUTH" });
  });

  it("请求本身有问题（400）不换模型", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await twoModels((b) => (b.model === "a" ? { status: 400, json: { error: "bad request" } } : ok("b")));
    await expect(gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] })).rejects.toMatchObject({ code: "UPSTREAM_BAD_REQUEST" });
    expect(fake.calls.length).toBe(1);
    expect((await calls()).length).toBe(1);
  });

  it("所有模型都失败时抛最后一个错误", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await twoModels(() => ({ status: 500, json: {} }));
    await expect(gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    expect((await calls()).length).toBe(2);
  });

  it("指定模型时先试指定的；不在列表里 400", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await twoModels(() => ok("好"));
    await gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] }, "b");
    expect(fake.calls[0]!.body.model).toBe("b");
    await expect(gatewayChat({ user: u, appCode: "health", purpose: "text" }, { messages: [] }, "zzz")).rejects.toMatchObject({ status: 400, code: "MODEL_NOT_ALLOWED" });
  });

  it("接口：purpose 支持 search，透传 model，非流式返回 model", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    fake = await startFakeUpstream({ "/chat/completions": () => ok("好") });
    const p = await createProvider({ name: "p", baseUrl: fake.url, apiKey: "k", models: ["s"] });
    await createRoute({ purpose: "search", providerId: p.id, model: "s", inputPrice: 1, outputPrice: 1 });
    const res = await chat(post({ userId: u.id, purpose: "search", messages: [], model: "s" }));
    expect((await res.json()).model).toBe("s");
  });

  it("流式：第一个连不上时用第二个，响应头带实际模型", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    fake = await startFakeUpstream({ "/chat/completions": () => ({ sse: [JSON.stringify({ choices: [{ delta: { content: "好" } }] }), JSON.stringify({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 1 } })] }) });
    const dead = await createProvider({ name: "dead", baseUrl: "http://127.0.0.1:9/v1", apiKey: "k", models: ["a"] });
    const p = await createProvider({ name: "p", baseUrl: fake.url, apiKey: "k", models: ["b"] });
    await createRoute({ purpose: "text", providerId: dead.id, model: "a", inputPrice: 1, outputPrice: 1 });
    await createRoute({ purpose: "text", providerId: p.id, model: "b", inputPrice: 1, outputPrice: 1 });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [], stream: true }));
    expect(res.headers.get("x-ai-model")).toBe("b");
    expect(await res.text()).toContain('"content":"好"');
    await new Promise((r) => setTimeout(r, 50));
    expect((await calls()).map((r) => [r.model, r.status])).toEqual([["a", "error"], ["b", "ok"]]);
  });
});
