import { beforeEach, describe, expect, it } from "vitest";
import { database } from "@/lib/server/db";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession, verifySession } from "@/lib/server/auth/session";
import { GET as listUsersApi } from "@/app/api/admin/users/route";
import { PATCH as patchUser } from "@/app/api/admin/users/[id]/route";
import { GET as listProvidersApi, POST as createProviderApi } from "@/app/api/admin/providers/route";
import { PUT as putSettings, GET as getSettings } from "@/app/api/admin/settings/route";
import { POST as postRoute, GET as listRoutesApi } from "@/app/api/admin/routes/route";
import { PATCH as patchRoute, DELETE as deleteRouteApi } from "@/app/api/admin/routes/[id]/route";
import { POST as setDefaultApi } from "@/app/api/admin/routes/[id]/default/route";
import { PATCH as patchProvider } from "@/app/api/admin/providers/[id]/route";
import { POST as resetSecret } from "@/app/api/admin/apps/[id]/secret/route";
import { POST as createAppApi } from "@/app/api/admin/apps/route";
import { PATCH as patchApp } from "@/app/api/admin/apps/[id]/route";
import { listApps, verifyAppCredential } from "@/lib/server/apps";

const req = (token: string, method = "GET", body?: unknown, url = "http://localhost/api/admin") =>
  new Request(url, { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function login(role: "admin" | "user", name: string = role) {
  const u = await createUser({ username: name, password: "secret123", nickname: name, role });
  return { user: u, token: (await createSession(u.id, {})).token };
}

describe("管理后台接口", () => {
  beforeEach(resetDb);

  it("普通用户访问返回 403", async () => {
    const { token } = await login("user");
    expect((await listUsersApi(req(token))).status).toBe(403);
  });

  it("列用户并带当日用量；禁用用户后其会话失效", async () => {
    const admin = await login("admin");
    const u = await login("user", "linxiao");
    const body = await (await listUsersApi(req(admin.token))).json();
    expect(body.users.map((x: any) => x.username).sort()).toEqual(["admin", "linxiao"]);
    expect(body.users.find((x: any) => x.username === "linxiao").limit).toBe(100000);
    expect((await patchUser(req(admin.token, "PATCH", { status: "disabled" }), params(u.user.id))).status).toBe(204);
    expect(await verifySession(u.token)).toBeNull();
  });

  it("不能修改自己的角色", async () => {
    const admin = await login("admin");
    const res = await patchUser(req(admin.token, "PATCH", { role: "user" }), params(admin.user.id));
    expect(res.status).toBe(400);
  });

  it("只改角色时不改动 daily_token_limit；管理员可改自己的额度", async () => {
    const admin = await login("admin");
    const u = await login("user", "linxiao");
    const row = (await (await listUsersApi(req(admin.token))).json()).users.find((x: any) => x.username === "linxiao");
    expect(row.dailyTokenLimit).toBeNull();
    expect(row.limit).toBe(100000);
    expect((await patchUser(req(admin.token, "PATCH", { role: "user" }), params(u.user.id))).status).toBe(204);
    const after = (await (await listUsersApi(req(admin.token))).json()).users.find((x: any) => x.username === "linxiao");
    expect(after.dailyTokenLimit).toBeNull();
    // 管理员给自己只改额度，不应触发 CANNOT_CHANGE_SELF
    expect((await patchUser(req(admin.token, "PATCH", { dailyTokenLimit: 5000 }), params(admin.user.id))).status).toBe(204);
    const me = (await (await listUsersApi(req(admin.token))).json()).users.find((x: any) => x.username === "admin");
    expect(me.dailyTokenLimit).toBe(5000);
  });

  it("新增供应商后列表只含 Key 末 4 位", async () => {
    const admin = await login("admin");
    await createProviderApi(req(admin.token, "POST", { name: "DS", baseUrl: "https://a/v1", apiKey: "sk-zzzz9876", models: ["m"] }));
    const body = await (await listProvidersApi(req(admin.token))).json();
    expect(body.providers[0].keyLast4).toBe("9876");
    expect(JSON.stringify(body)).not.toContain("sk-zzzz");
  });

  it("保存路由：asr 可绑豆包语音供应商，其余用途拒绝并返回 ROUTE_KIND_MISMATCH", async () => {
    const admin = await login("admin");
    const volc = (await (await createProviderApi(req(admin.token, "POST", { name: "豆包", kind: "volc_asr", baseUrl: "wss://x/bigmodel_nostream", apiKey: "k-volc", models: ["volc.seedasr.sauc.duration"] }))).json()).provider;
    const oa = (await (await createProviderApi(req(admin.token, "POST", { name: "new-api", baseUrl: "http://127.0.0.1:3003/v1", apiKey: "sk-abc", models: ["m"] }))).json()).provider;
    expect(oa.kind).toBe("openai");
    const put = (purpose: string, providerId: number, model = "m") => postRoute(req(admin.token, "POST", { purpose, providerId, model, label: "", inputPrice: 1, outputPrice: 0, sort: 0 }));
    expect((await put("asr", volc.id)).status).toBe(201);
    expect((await put("text", volc.id)).status).toBe(400);
    expect(await (await put("text", volc.id)).json()).toMatchObject({ code: "ROUTE_KIND_MISMATCH" });
    expect((await put("text", oa.id)).status).toBe(201);
  });

  it("路由：同用途同模型重复返回 409；修改时改成豆包语音供应商返回 400；列表含 label、isDefault", async () => {
    const admin = await login("admin");
    const oa = (await (await createProviderApi(req(admin.token, "POST", { name: "new-api", baseUrl: "http://127.0.0.1:3003/v1", apiKey: "sk-abc", models: ["m", "m2"] }))).json()).provider;
    const volc = (await (await createProviderApi(req(admin.token, "POST", { name: "豆包", kind: "volc_asr", baseUrl: "wss://x/bigmodel_nostream", apiKey: "k-volc", models: ["volc.seedasr.sauc.duration"] }))).json()).provider;
    const a = (await (await postRoute(req(admin.token, "POST", { purpose: "text", providerId: oa.id, model: "m", label: "主模型", inputPrice: 1, outputPrice: 0, sort: 0 }))).json()).route;
    expect(a).toMatchObject({ model: "m", label: "主模型", isDefault: true });
    const dup = await postRoute(req(admin.token, "POST", { purpose: "text", providerId: oa.id, model: "m", label: "", inputPrice: 1, outputPrice: 0, sort: 0 }));
    expect(dup.status).toBe(409);
    expect(await dup.json()).toMatchObject({ code: "ROUTE_EXISTS" });
    expect((await patchRoute(req(admin.token, "PATCH", { providerId: volc.id }), params(a.id))).status).toBe(400);
    expect((await patchRoute(req(admin.token, "PATCH", { label: "改名", sort: 3 }), params(a.id))).status).toBe(204);
    const list = await (await listRoutesApi(req(admin.token))).json();
    expect(list.routes.find((r: any) => r.id === a.id)).toMatchObject({ label: "改名", sort: 3 });
    const b = (await (await postRoute(req(admin.token, "POST", { purpose: "text", providerId: oa.id, model: "m2", label: "", inputPrice: 1, outputPrice: 0, sort: 0 }))).json()).route;
    expect((await setDefaultApi(req(admin.token, "POST"), params(b.id))).status).toBe(204);
    const after = (await (await listRoutesApi(req(admin.token))).json()).routes.filter((r: any) => r.purpose === "text");
    expect(after.filter((r: any) => r.isDefault).map((r: any) => r.model)).toEqual(["m2"]);
    expect((await deleteRouteApi(req(admin.token, "DELETE"), params(b.id))).status).toBe(204);
    const last = (await (await listRoutesApi(req(admin.token))).json()).routes.filter((r: any) => r.purpose === "text");
    expect(last.map((r: any) => [r.model, r.isDefault])).toEqual([["m", true]]);
  });

  it("修改供应商类型：已绑非语音用途路由时改成 volc_asr 返回 400 ROUTE_KIND_MISMATCH", async () => {
    const admin = await login("admin");
    const oa = (await (await createProviderApi(req(admin.token, "POST", { name: "new-api", baseUrl: "http://127.0.0.1:3003/v1", apiKey: "sk-abc", models: ["m"] }))).json()).provider;
    expect((await postRoute(req(admin.token, "POST", { purpose: "text", providerId: oa.id, model: "m", label: "", inputPrice: 1, outputPrice: 0, sort: 0 }))).status).toBe(201);
    const r = await patchProvider(req(admin.token, "PATCH", { kind: "volc_asr" }), params(oa.id));
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ code: "ROUTE_KIND_MISMATCH" });
  });

  it("修改设置", async () => {
    const admin = await login("admin");
    expect((await putSettings(req(admin.token, "PUT", { defaultDailyTokens: 50000, globalDailyCostCap: 30 }))).status).toBe(204);
    expect(await (await getSettings(req(admin.token))).json()).toMatchObject({ defaultDailyTokens: 50000, globalDailyCostCap: 30 });
  });

  it("重置应用凭证只返回一次明文，可用于校验", async () => {
    const admin = await login("admin");
    const health = (await listApps()).find((a) => a.code === "health")!;
    const { secret } = await (await resetSecret(req(admin.token, "POST"), params(health.id))).json();
    expect(await verifyAppCredential("health", secret)).toBe(true);
  });

  it("登记和编辑应用都可保存描述", async () => {
    const admin = await login("admin");
    const body = { code: "notes", name: "笔记", icon: "notes", entryUrl: "/notes", widgetPath: null, description: "随手记", sort: 5 };
    const { id } = await (await createAppApi(req(admin.token, "POST", body))).json();
    expect((await listApps()).find((a) => a.id === id)!.description).toBe("随手记");
    expect((await patchApp(req(admin.token, "PATCH", { description: "改过的描述" }), params(id))).status).toBe(204);
    expect((await listApps()).find((a) => a.id === id)!.description).toBe("改过的描述");
    // resetDb 不清 apps 表，自己收尾
    await database().query("DELETE FROM apps WHERE id = ?", [id]);
  });
});
