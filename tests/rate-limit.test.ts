import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { checkLoginAllowed, recordLoginAttempt } from "@/lib/server/auth/rate-limit";

const t0 = new Date("2026-11-28T10:00:00+08:00");
const min = (n: number) => new Date(t0.getTime() + n * 60_000);

describe("登录限流", () => {
  beforeEach(resetDb);

  it("同一账号 15 分钟内失败 5 次后锁定，15 分钟后解锁", async () => {
    for (let i = 0; i < 5; i++) await recordLoginAttempt("zm", `10.0.0.${i}`, false, min(i));
    const r = await checkLoginAllowed("zm", "10.0.0.9", min(5));
    expect(r.allowed).toBe(false);
    expect(await checkLoginAllowed("zm", "10.0.0.9", min(20))).toEqual({ allowed: true });
  });

  it("同一 IP 15 分钟内失败 20 次后锁定", async () => {
    for (let i = 0; i < 20; i++) await recordLoginAttempt(`u${i}`, "1.2.3.4", false, min(0));
    expect((await checkLoginAllowed("other", "1.2.3.4", min(1))).allowed).toBe(false);
    expect((await checkLoginAllowed("other", "5.6.7.8", min(1))).allowed).toBe(true);
  });

  it("成功登录不计入失败次数", async () => {
    for (let i = 0; i < 6; i++) await recordLoginAttempt("zm", "1.1.1.1", true, min(i));
    expect((await checkLoginAllowed("zm", "1.1.1.1", min(7))).allowed).toBe(true);
  });
});
