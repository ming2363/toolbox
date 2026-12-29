import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createProvider, createRoute } from "@/lib/server/ai/repo";
import { listApps, resetAppSecret } from "@/lib/server/apps";
import { POST as chat } from "@/app/api/internal/ai/chat/route";
import { POST as image } from "@/app/api/internal/ai/image/route";
import { database } from "@/lib/server/db";

process.env.SEARXNG_URL = "http://127.0.0.1:1"; // 联网搜索处于可用状态
let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let secret = "";
const post = (body: unknown) => new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-app-code": "fate", "x-app-secret": secret }, body: JSON.stringify(body) });

beforeEach(async () => {
  await resetDb();
  fake = await startFakeUpstream({
    "/chat/completions": (b) => b.model === "cheap" ? { status: 500 } : ({ sse: [JSON.stringify({ choices: [{ delta: { reasoning_content: "想" } }] }), JSON.stringify({ choices: [{ delta: { content: "{}" }, finish_reason: "stop" }] }), JSON.stringify({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } })] }),
    "/images/generations": () => ({ json: { output: { choices: [{ message: { content: [{ image: "https://x.aliyuncs.com/a.png" }] } }] } } }),
  });
  const p = await createProvider({ name: "千问", baseUrl: fake.url, apiKey: "sk-q", models: ["m", "qwen-image"] });
  await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 2 });
  const img = await createProvider({ name: "千问生图", baseUrl: fake.url, apiKey: "sk-q", models: ["qwen-image"] });
  await createRoute({ purpose: "image", providerId: img.id, model: "qwen-image", inputPrice: 0.2, outputPrice: 0 });
  const fate = (await listApps()).find((a) => a.code === "fate")!;
  secret = await resetAppSecret(fate.id);
});
afterEach(() => fake.close());

describe("三期网关能力", () => {
  it("深度思考参数透传，思考内容随流返回，支持超长输出", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [], stream: true, responseFormat: "json", maxTokens: 131072, extra: { enable_thinking: true, reasoning_effort: "max" } }));
    const text = await res.text();
    expect(text).toContain("reasoning_content");
    expect(text).toContain("[DONE]");
    expect(fake.calls[0]!.body).toMatchObject({ enable_thinking: true, reasoning_effort: "max", max_tokens: 131072 });
  });

  it("可指定温度、单次时限和思考预算；只用指定模型时出错也不换别的，不挂联网搜索", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const p = await createProvider({ name: "便宜的", baseUrl: fake.url, apiKey: "sk-q", models: ["cheap"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "cheap", inputPrice: 1, outputPrice: 2 });
    const body = { userId: u.id, purpose: "text", model: "cheap", strictModel: true, webSearch: false, temperature: 0.9, timeoutMs: 5000, messages: [], extra: { thinking: { type: "disabled" }, thinking_budget: 500 } };
    expect((await chat(post(body))).status).toBe(502);
    expect(fake.calls.map((c) => c.body.model)).toEqual(["cheap"]);
    expect(fake.calls[0]!.body).toMatchObject({ temperature: 0.9, thinking: { type: "disabled" }, thinking_budget: 500 });
    expect(fake.calls[0]!.body.tools).toBeUndefined();
    await chat(post({ ...body, webSearch: true }));
    expect(fake.calls.at(-1)!.body.tools).toHaveLength(1);
    for (const bad of [{ model: "没接入" }, { model: undefined }, { stream: true }]) expect((await chat(post({ ...body, ...bad }))).status).toBe(400);
    expect((await chat(post({ ...body, extra: { thinking: { type: "别的" } } }))).status).toBe(400);
  });

  it("extra 里的其他键被拒绝", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    expect((await chat(post({ userId: u.id, purpose: "text", messages: [], extra: { temperature: 2 } }))).status).toBe(400);
  });

  it("图像生成走 /images/generations 并按张计费", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const res = await image(post({ userId: u.id, body: { input: { messages: [] }, parameters: { size: "1024*1536" } } }));
    expect((await res.json()).output.choices[0].message.content[0].image).toContain("aliyuncs.com");
    // Base URL 是供应商的 /v1 根，路径固定为 /images/generations
    expect(fake.calls.at(-1)!.path).toBe("/images/generations");
    expect(fake.calls.at(-1)!.body).toMatchObject({ model: "qwen-image", input: { messages: [] }, parameters: { size: "1024*1536" } });
    const [rows] = await database().query<any[]>("SELECT purpose, cost FROM ai_calls WHERE purpose = 'image'");
    expect(Number(rows[0].cost)).toBe(0.2);
  });
});
