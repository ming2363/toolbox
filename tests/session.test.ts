import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { hashPassword, verifyPassword } from "@/lib/server/auth/password";
import { SESSION_TTL_DAYS, createSession, revokeAllSessions, revokeSession, verifySession } from "@/lib/server/auth/session";
import { database } from "@/lib/server/db";

const DAY = 86_400_000;

describe("密码", () => {
  it("哈希后可校验，错误密码校验失败", async () => {
    const h = await hashPassword("secret123");
    expect(h).not.toContain("secret123");
    expect(await verifyPassword(h, "secret123")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
  });
});

describe("会话", () => {
  beforeEach(resetDb);

  it("新会话可校验，数据库只存令牌哈希", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const [rows] = await database().query<any[]>("SELECT token_hash FROM sessions");
    expect(rows[0].token_hash).not.toBe(token);
    const v = await verifySession(token);
    expect(v?.user.username).toBe("zm");
    expect(v?.renewed).toBe(false);
  });

  it("超过 1 天未续期时续期到 TTL 天后", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const t0 = new Date("2026-11-01T10:00:00+08:00");
    const { token } = await createSession(u.id, {}, t0);
    const t1 = new Date(t0.getTime() + 2 * DAY);
    const v = await verifySession(token, t1);
    expect(v?.renewed).toBe(true);
    expect(v?.expiresAt.getTime()).toBe(t1.getTime() + SESSION_TTL_DAYS * DAY);
  });

  it("过期或用户禁用后校验失败", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const t0 = new Date("2026-11-01T10:00:00+08:00");
    const { token } = await createSession(u.id, {}, t0);
    expect(await verifySession(token, new Date(t0.getTime() + (SESSION_TTL_DAYS + 1) * DAY))).toBeNull();
    const { token: t2 } = await createSession(u.id, {});
    await database().query("UPDATE users SET status = 'disabled' WHERE id = ?", [u.id]);
    expect(await verifySession(t2)).toBeNull();
  });

  it("退出当前与退出所有设备", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const a = await createSession(u.id, {});
    const b = await createSession(u.id, {});
    const c = await createSession(u.id, {});
    await revokeSession(a.token);
    expect(await verifySession(a.token)).toBeNull();
    await revokeAllSessions(u.id, b.token);
    expect(await verifySession(b.token)).not.toBeNull();
    expect(await verifySession(c.token)).toBeNull();
  });
});
