import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession, verifySession } from "@/lib/server/auth/session";
import { GET, PATCH } from "@/app/api/me/route";
import { POST as changePw } from "@/app/api/me/password/route";
import { database } from "@/lib/server/db";

const r = (method: string, token: string, body?: unknown) =>
  new Request("http://localhost/api/me", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("个人中心接口", () => {
  beforeEach(resetDb);

  it("读取个人信息与当日用量", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const body = await (await GET(r("GET", token))).json();
    expect(body.user.nickname).toBe("张明");
    expect(body.usage).toEqual({ usedTokens: 0, limit: 100000 });
  });

  it("修改昵称", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const res = await PATCH(r("PATCH", token, { nickname: "明明" }));
    expect((await res.json()).user.nickname).toBe("明明");
  });

  it("今日调用明细按应用与用途汇总，只含本人", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const other = await createUser({ username: "lin", password: "secret123", nickname: "林" });
    const { token } = await createSession(u.id, {});
    await database().query(
      "INSERT INTO ai_calls (user_id, app_code, purpose, model, input_tokens, output_tokens, status) VALUES (?, 'health', 'vision', 'm', 100, 20, 'ok'), (?, 'health', 'vision', 'm', 30, 10, 'ok'), (?, 'health', 'text', 'm', 40, 0, 'ok'), (?, 'fate', 'text', 'm', 999, 0, 'ok')",
      [u.id, u.id, u.id, other.id],
    );
    const body = await (await GET(r("GET", token))).json();
    expect(body.calls).toEqual([
      { app: "健康小助手", purpose: "vision", count: 2, tokens: 160 },
      { app: "健康小助手", purpose: "text", count: 1, tokens: 40 },
    ]);
  });

  it("改密码：旧密码错误 400；成功后其他设备失效", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const a = await createSession(u.id, {});
    const b = await createSession(u.id, {});
    expect((await changePw(r("POST", a.token, { oldPassword: "x", newPassword: "newpass123" }))).status).toBe(400);
    expect((await changePw(r("POST", a.token, { oldPassword: "secret123", newPassword: "newpass123" }))).status).toBe(204);
    expect(await verifySession(a.token)).not.toBeNull();
    expect(await verifySession(b.token)).toBeNull();
  });
});
