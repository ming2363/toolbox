import { beforeEach, describe, expect, it, vi } from "vitest";
import * as users from "@/lib/server/users";
import { resetDb } from "./helpers/db";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as touch } from "@/app/api/auth/touch/route";
import { POST as restore } from "@/app/api/auth/restore/route";
import { verifySession } from "@/lib/server/auth/session";
import { database } from "@/lib/server/db";

function req(body: unknown, cookie?: string) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}
const tokenOf = (res: Response) => /tb_session=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";

describe("认证接口", () => {
  beforeEach(resetDb);

  it("注册即登录，默认普通用户，Cookie 为 HttpOnly 且 180 天", async () => {
    const res = await register(req({ username: "zm_01", password: "secret123", nickname: "张明" }));
    expect(res.status).toBe(201);
    expect((await res.json()).user.role).toBe("user");
    const sc = res.headers.get("set-cookie")!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/Max-Age=15552000/);
    expect(await verifySession(tokenOf(res))).not.toBeNull();
  });

  it("用户名格式不合法或密码太短返回 400，重复用户名返回 409", async () => {
    expect((await register(req({ username: "a", password: "secret123", nickname: "x" }))).status).toBe(400);
    expect((await register(req({ username: "zm", password: "short", nickname: "x" }))).status).toBe(400);
    await register(req({ username: "zm01", password: "secret123", nickname: "x" }));
    expect((await register(req({ username: "zm01", password: "secret123", nickname: "y" }))).status).toBe(409);
  });

  it("密码错误 401，连续 5 次后 429", async () => {
    await register(req({ username: "zm", password: "secret123", nickname: "x" }));
    for (let i = 0; i < 5; i++) expect((await login(req({ username: "zm", password: "bad" }))).status).toBe(401);
    const locked = await login(req({ username: "zm", password: "secret123" }));
    expect(locked.status).toBe(429);
    expect((await locked.json()).code).toBe("LOCKED");
  });

  it("并发注册同名用户（唯一键冲突）返回 409", async () => {
    const spy = vi.spyOn(users, "createUser").mockRejectedValueOnce(Object.assign(new Error("Duplicate entry"), { code: "ER_DUP_ENTRY" }));
    try {
      const res = await register(req({ username: "zmdup", password: "secret123", nickname: "x" }));
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe("USERNAME_TAKEN");
    } finally { spy.mockRestore(); }
  });

  it("登录成功后可退出", async () => {
    await register(req({ username: "zm01", password: "secret123", nickname: "x" }));
    const res = await login(req({ username: "zm01", password: "secret123" }));
    expect(res.status).toBe(200);
    const token = tokenOf(res);
    expect((await logout(req({}, `tb_session=${token}`))).status).toBe(204);
    expect(await verifySession(token)).toBeNull();
  });

  it("登录响应带备份凭证；Cookie 丢失后可用备份恢复会话", async () => {
    await register(req({ username: "zm03", password: "secret123", nickname: "x" }));
    const res = await login(req({ username: "zm03", password: "secret123" }));
    const body = await res.json();
    expect(body.token).toBeTruthy();
    const restored = await restore(req({ token: body.token }));
    expect(restored.status).toBe(200);
    expect(restored.headers.get("set-cookie")).toContain("Max-Age=");
    expect(tokenOf(restored)).toBe(body.token);
    expect((await restore(req({ token: "bad" }))).status).toBe(401);
    await logout(req({}, `tb_session=${body.token}`));
    expect((await restore(req({ token: body.token }))).status).toBe(401);
  });

  it("伪造 X-Forwarded-For 第一个值不影响按 IP 计数；X-Real-IP 优先", async () => {
    await register(req({ username: "zm", password: "secret123", nickname: "x" }));
    // 同一真实 IP，每次伪造不同的 X-Forwarded-For 首段并用不同用户名（避开每用户 5 次的限制），累计 20 次失败后应被锁
    for (let i = 0; i < 20; i++) {
      const r = new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7", "x-forwarded-for": `1.1.${i}.1, 10.0.0.1` }, body: JSON.stringify({ username: `nouser${i}`, password: "bad" }) });
      expect((await login(r)).status).toBe(401);
    }
    const locked = await login(new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7", "x-forwarded-for": "1.1.1.1, 10.0.0.1" }, body: JSON.stringify({ username: "zm", password: "secret123" }) }));
    expect(locked.status).toBe(429);
    // 没有 X-Real-IP 时取 X-Forwarded-For 最后一个值（Nginx 追加的真实地址）
    await register(new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "8.8.8.8" }, body: JSON.stringify({ username: "zm02", password: "secret123", nickname: "y" }) }));
    const other = await login(new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "1.1.1.1, 8.8.8.8" }, body: JSON.stringify({ username: "zm02", password: "secret123" }) }));
    expect(other.status).toBe(200);
  });

  it("touch：未登录 401，已登录 204", async () => {
    expect((await touch(req({}))).status).toBe(401);
    const r = await register(req({ username: "zm01", password: "secret123", nickname: "x" }));
    expect((await touch(req({}, `tb_session=${tokenOf(r)}`))).status).toBe(204);
  });

  it("touch：页面渲染已续期后仍重新下发 Cookie（180 天）", async () => {
    const r = await register(req({ username: "zm02", password: "secret123", nickname: "x" }));
    const token = tokenOf(r);
    await database().query("UPDATE sessions SET last_renewed_at = DATE_SUB(NOW(), INTERVAL 2 DAY) WHERE token_hash = SHA2(?, 256)", [token]);
    // 模拟页面服务端渲染：verifySession 已把数据库续期
    expect((await verifySession(token))?.renewed).toBe(true);
    const res = await touch(req({}, `tb_session=${token}`));
    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/tb_session=/);
    expect(Number(/Max-Age=(\d+)/.exec(cookie)?.[1])).toBe(15552000);
  });
});
