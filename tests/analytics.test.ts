import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { listApps, resetAppSecret } from "@/lib/server/apps";
import { recordEvents, analyticsSummary, listEvents } from "@/lib/server/analytics";
import { database } from "@/lib/server/db";
import { POST as postEvents } from "@/app/api/events/route";
import { POST as postInternal } from "@/app/api/internal/events/route";
import { GET as getSummary } from "@/app/api/admin/analytics/route";
import { GET as getEvents } from "@/app/api/admin/analytics/events/route";

const req = (method: string, token: string, body?: unknown) =>
  new Request("http://x", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

async function newUser(name = "ev", role?: "admin" | "user") {
  const u = await createUser({ username: name, password: "secret123", nickname: name, role });
  const { token } = await createSession(u.id, {});
  return { u, token };
}

beforeEach(async () => { await resetDb(); });

describe("埋点上报", () => {
  it("登录用户上报记到本人，匿名上报 user_id 为空", async () => {
    const { u, token } = await newUser();
    const r1 = await postEvents(req("POST", token, { events: [{ name: "page_view", path: "/mbti", label: "MBTI" }, { name: "click", path: "/mbti", label: "开始测试" }] }));
    expect(r1.status).toBe(204);
    const r2 = await postEvents(new Request("http://x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ name: "page_view", path: "/login" }] }) }));
    expect(r2.status).toBe(204);
    const [rows] = await database().query<any[]>("SELECT app, user_id, name FROM events ORDER BY id");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ app: "toolbox", user_id: u.id, name: "page_view" });
    expect(rows[2]!.user_id).toBeNull();
  });

  it("非法报文静默丢弃不落库", async () => {
    const r = await postEvents(new Request("http://x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ name: "hack", path: "/" }] }) }));
    expect(r.status).toBe(204);
    const [[c]] = await database().query<any[]>("SELECT COUNT(*) AS n FROM events");
    expect(Number(c.n)).toBe(0);
  });

  it("内部接口按应用凭证鉴权并记到来源应用", async () => {
    const { u } = await newUser();
    const health = (await listApps()).find((a) => a.code === "health")!;
    const secret = await resetAppSecret(health.id);
    const body = { userId: u.id, events: [{ name: "click", path: "/ask", label: "发送" }] };
    const ok = await postInternal(new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret }, body: JSON.stringify(body) }));
    expect(ok.status).toBe(204);
    const bad = await postInternal(new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": "bad" }, body: JSON.stringify(body) }));
    expect(bad.status).toBe(401);
    const [rows] = await database().query<any[]>("SELECT app, user_id FROM events");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ app: "health", user_id: u.id });
  });
});

describe("看板与明细", () => {
  it("汇总按应用统计 PV/UV/点击与热门页面、操作", async () => {
    const { u } = await newUser();
    await recordEvents("toolbox", u.id, [{ name: "page_view", path: "/mbti", label: "MBTI" }, { name: "page_view", path: "/mbti", label: "MBTI" }, { name: "click", path: "/mbti", label: "开始测试" }]);
    await recordEvents("health", null, [{ name: "page_view", path: "/ask" }]);
    const s = await analyticsSummary(7);
    const tb = s.apps.find((a) => a.app === "toolbox")!;
    expect(tb).toMatchObject({ pv: 2, uv: 1, clicks: 1, pvToday: 2 });
    expect(s.pages[0]).toMatchObject({ app: "toolbox", path: "/mbti", pv: 2 });
    expect(s.actions[0]).toMatchObject({ label: "开始测试", n: 1 });
    expect(s.daily.length).toBeGreaterThan(0);
  });

  it("明细支持应用/类型/关键词筛选与分页", async () => {
    const { u } = await newUser();
    await recordEvents("toolbox", u.id, Array.from({ length: 60 }, (_, i) => ({ name: "click" as const, path: `/p${i}`, label: `按钮${i}` })));
    await recordEvents("health", u.id, [{ name: "page_view", path: "/ask" }]);
    const p1 = await listEvents({ app: "toolbox", name: "click", page: 1 });
    expect(p1.total).toBe(60);
    expect(p1.events).toHaveLength(50);
    expect(p1.events[0]!.nickname).toBe("ev");
    const p2 = await listEvents({ app: "toolbox", page: 2 });
    expect(p2.events).toHaveLength(10);
    const q = await listEvents({ q: "按钮59", page: 1 });
    expect(q.total).toBe(1);
  });

  it("管理接口仅管理员可用", async () => {
    const { token } = await newUser("plain");
    expect((await getSummary(req("GET", token))).status).toBe(403);
    expect((await getEvents(req("GET", token))).status).toBe(403);
    const { token: admin } = await newUser("boss", "admin");
    const r = await getSummary(new Request("http://x/api/admin/analytics?days=30", { headers: { cookie: `tb_session=${admin}` } }));
    expect(r.status).toBe(200);
    expect((await r.json()).days).toBe(30);
  });
});
