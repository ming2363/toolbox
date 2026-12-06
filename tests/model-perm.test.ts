import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createProvider, createRoute, getUserModels, setUserModels } from "@/lib/server/ai/repo";
import { listApps, resetAppSecret } from "@/lib/server/apps";
import { POST as chat } from "@/app/api/internal/ai/chat/route";
import { GET as models } from "@/app/api/internal/ai/models/route";

let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let secret = "";
const post = (body: unknown) => new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-app-code": "fate", "x-app-secret": secret }, body: JSON.stringify(body) });
const getModels = (q: string) => new Request(`http://x?${q}`, { headers: { "x-app-code": "fate", "x-app-secret": secret } });

beforeEach(async () => {
  await resetDb();
  fake = await startFakeUpstream({ "/chat/completions": () => ({ sse: [JSON.stringify({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }), JSON.stringify({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 1 } })] }) });
  const p = await createProvider({ name: "P", baseUrl: fake.url, apiKey: "sk", models: ["m", "m2"] });
  await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 2 });
  await createRoute({ purpose: "text", providerId: p.id, model: "m2", inputPrice: 1, outputPrice: 2 });
  const fate = (await listApps()).find((a) => a.code === "fate")!;
  secret = await resetAppSecret(fate.id);
});
afterEach(() => fake.close());

describe("模型权限", () => {
  it("未配置白名单=不限制，写入后去重生效", async () => {
    expect(await getUserModels()).toBeNull();
    await setUserModels(["m2", "m2", " "]);
    expect(await getUserModels()).toEqual(["m2"]);
  });

  it("普通用户指定白名单外模型被拒，白名单内放行", async () => {
    await setUserModels(["m2"]);
    const u = await createUser({ username: "u", password: "secret123", nickname: "U" });
    expect((await chat(post({ userId: u.id, purpose: "text", model: "m", messages: [], stream: true }))).status).toBe(403);
    expect((await chat(post({ userId: u.id, purpose: "text", model: "m2", messages: [], stream: true }))).status).toBe(200);
  });

  it("普通用户不指定模型时落到白名单内的模型", async () => {
    await setUserModels(["m2"]);
    const u = await createUser({ username: "u", password: "secret123", nickname: "U" });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [], stream: true }));
    expect(res.status).toBe(200);
    expect(fake.calls.at(-1)!.body.model).toBe("m2");
  });

  it("管理员不受白名单限制", async () => {
    await setUserModels(["m2"]);
    const a = await createUser({ username: "a", password: "secret123", nickname: "A", role: "admin" });
    expect((await chat(post({ userId: a.id, purpose: "text", model: "m", messages: [], stream: true }))).status).toBe(200);
  });

  it("模型列表按用户过滤，管理员看全部", async () => {
    await setUserModels(["m2"]);
    const u = await createUser({ username: "u", password: "secret123", nickname: "U" });
    const a = await createUser({ username: "a", password: "secret123", nickname: "A", role: "admin" });
    const ul = (await (await models(getModels(`purpose=text&userId=${u.id}`))).json()).models.map((m: { model: string }) => m.model);
    const al = (await (await models(getModels(`purpose=text&userId=${a.id}`))).json()).models.map((m: { model: string }) => m.model);
    expect(ul).toEqual(["m2"]);
    expect(al).toEqual(["m", "m2"]);
  });
});
