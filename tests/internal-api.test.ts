import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { createProvider, createRoute, setSetting } from "@/lib/server/ai/repo";
import { recordCall } from "@/lib/server/ai/ledger";
import { resetAppSecret, listApps } from "@/lib/server/apps";
import { POST as verify } from "@/app/api/internal/auth/verify/route";
import { POST as chat } from "@/app/api/internal/ai/chat/route";
import { GET as models } from "@/app/api/internal/ai/models/route";
import { database } from "@/lib/server/db";

let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let secret = "";
const H = () => ({ "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret });
const post = (body: unknown, headers = H()) => new Request("http://localhost/x", { method: "POST", headers, body: JSON.stringify(body) });

beforeEach(async () => {
  await resetDb();
  fake = await startFakeUpstream({
    "/chat/completions": (b) => b.stream
      ? { sse: [JSON.stringify({ choices: [{ delta: { content: "好" } }] }), JSON.stringify({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 1 } })] }
      : { json: { choices: [{ message: { content: "{\"ok\":true}" } }], usage: { prompt_tokens: 100, completion_tokens: 20 } } },
  });
  const p = await createProvider({ name: "假模型", baseUrl: fake.url, apiKey: "sk-test", models: ["m"] });
  await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 2, outputPrice: 8 });
  const health = (await listApps()).find((a) => a.code === "health")!;
  secret = await resetAppSecret(health.id);
});
afterEach(() => fake.close());

describe("内部接口", () => {
  it("凭证错误 401", async () => {
    const res = await verify(post({ sessionToken: "x" }, { ...H(), "x-app-secret": "bad" }));
    expect(res.status).toBe(401);
  });

  it("会话校验返回用户身份", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const body = await (await verify(post({ sessionToken: token }))).json();
    expect(body).toEqual({ userId: u.id, username: "zm", nickname: "张明", role: "user" });
    expect((await verify(post({ sessionToken: "nope" }))).status).toBe(401);
  });

  it("非流式对话：返回内容并记账，Key 不出现在响应里", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [{ role: "user", content: "hi" }], responseFormat: "json" }));
    const body = await res.json();
    expect(body.content).toBe("{\"ok\":true}");
    expect(body.usage).toEqual({ inputTokens: 100, outputTokens: 20 });
    expect(JSON.stringify(body)).not.toContain("sk-test");
    expect(fake.calls[0]!.body.response_format).toEqual({ type: "json_object" });
    const [rows] = await database().query<any[]>("SELECT app_code, input_tokens, output_tokens, cost, status FROM ai_calls");
    expect(rows[0]).toMatchObject({ app_code: "health", input_tokens: 100, output_tokens: 20, status: "ok" });
    expect(Number(rows[0].cost)).toBeCloseTo(0.00036);
  });

  it("流式对话：转发 SSE，结束后记账", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [], stream: true }));
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(await res.text()).toContain('"content":"好"');
    await new Promise((r) => setTimeout(r, 50));
    const [rows] = await database().query<any[]>("SELECT input_tokens, output_tokens FROM ai_calls");
    expect(rows[0]).toMatchObject({ input_tokens: 4, output_tokens: 1 });
  });

  it("模型列表接口：需要应用凭证，返回不含 Key，purpose 不合法 400", async () => {
    expect((await models(new Request("http://localhost/x?purpose=text", { headers: H() }))).status).toBe(200);
    const res = await models(new Request("http://localhost/x?purpose=text", { headers: H() }));
    const body = await res.json();
    expect(body.models).toEqual([{ model: "m", label: "m", isDefault: true }]);
    expect(JSON.stringify(body)).not.toContain("sk-test");
    expect((await models(new Request("http://localhost/x?purpose=nope", { headers: H() }))).status).toBe(400);
    expect((await models(new Request("http://localhost/x?purpose=text"))).status).toBe(401);
  });

  it("全站费用到上限返回 429，且不调用上游", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    await setSetting("global_daily_cost_cap", 1);
    await recordCall({ userId: u.id, appCode: "health", purpose: "text", providerId: null, model: "m", inputTokens: 0, outputTokens: 0, cost: 2, durationMs: 1, status: "ok", overQuota: false });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [] }));
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("GLOBAL_BUDGET_EXCEEDED");
    expect(fake.calls.length).toBe(0);
  });

  it("上游失败记为 error 并返回 502", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    await fake.close();
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [] }));
    expect(res.status).toBe(502);
    const [rows] = await database().query<any[]>("SELECT status FROM ai_calls");
    expect(rows[0].status).toBe("error");
    fake = await startFakeUpstream({});
  });
});
