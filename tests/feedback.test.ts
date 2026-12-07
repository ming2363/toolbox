import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { GET as listApi, POST as createApi } from "@/app/api/feedback/route";
import { GET as adminList } from "@/app/api/admin/feedback/route";
import { PATCH as adminPatch } from "@/app/api/admin/feedback/[id]/route";

const req = (method: string, token: string, body?: unknown) =>
  new Request("http://x", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

async function newUser(name = "fb", role?: "admin" | "user") {
  const u = await createUser({ username: name, password: "secret123", nickname: name, role });
  const { token } = await createSession(u.id, {});
  return { u, token };
}

beforeEach(async () => { await resetDb(); });

describe("留言板", () => {
  it("登录用户可发布并看到所有人的留言", async () => {
    const { token } = await newUser("甲");
    const { token: t2 } = await newUser("乙");
    const r = await createApi(req("POST", token, { content: "希望加一个记账功能" }));
    expect(r.status).toBe(200);
    const item = (await r.json()).item;
    expect(item).toMatchObject({ nickname: "甲", content: "希望加一个记账功能", status: "open" });
    await createApi(req("POST", t2, { content: "星座页面想要周视图" }));
    const list = await (await listApi(req("GET", t2))).json();
    expect(list.feedback).toHaveLength(2);
    expect(list.feedback[0].nickname).toBe("乙");
  });

  it("未登录 401，空内容 400，一小时超过 5 条 429", async () => {
    expect((await listApi(new Request("http://x"))).status).toBe(401);
    const { token } = await newUser();
    expect((await createApi(req("POST", token, { content: "  " }))).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await createApi(req("POST", token, { content: `建议${i}` }))).status).toBe(200);
    expect((await createApi(req("POST", token, { content: "第六条" }))).status).toBe(429);
  });

  it("管理员按状态筛选并标记处理，普通用户无权", async () => {
    const { token } = await newUser("u1");
    const { token: admin } = await newUser("boss", "admin");
    const { item } = await (await createApi(req("POST", token, { content: "加个夜间模式" }))).json();
    expect((await adminPatch(req("PATCH", token, { status: "done" }), { params: Promise.resolve({ id: String(item.id) }) })).status).toBe(403);
    const ok = await adminPatch(req("PATCH", admin, { status: "done" }), { params: Promise.resolve({ id: String(item.id) }) });
    expect(ok.status).toBe(200);
    const done = await (await adminList(new Request("http://x/api/admin/feedback?status=done", { headers: { cookie: `tb_session=${admin}` } }))).json();
    expect(done.feedback).toHaveLength(1);
    expect(done.feedback[0].status).toBe("done");
    const open = await (await adminList(new Request("http://x/api/admin/feedback?status=open", { headers: { cookie: `tb_session=${admin}` } }))).json();
    expect(open.feedback).toHaveLength(0);
  });
});
