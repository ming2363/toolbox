import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { checkQuota, costOf, costToday } from "@/lib/server/ai/quota";
import { recordCall } from "@/lib/server/ai/ledger";
import { setSetting } from "@/lib/server/ai/repo";
import { database } from "@/lib/server/db";

const call = (userId: number, tokens: number, cost: number) =>
  recordCall({ userId, appCode: "health", purpose: "text", providerId: null, model: "m", inputTokens: tokens, outputTokens: 0, cost, durationMs: 10, status: "ok", overQuota: false });

describe("额度与费用", () => {
  beforeEach(resetDb);

  it("费用按元/百万 Token 计算", () => {
    expect(costOf(1_000_000, 500_000, 2, 8)).toBe(6);
    expect(costOf(1234, 0, 3, 9)).toBe(0.003702);
  });

  it("普通用户超过默认上限不拦截，只标记超额；单独上限优先", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await call(u.id, 100000, 0.1);
    expect(await checkQuota(u)).toEqual({ overQuota: true });
    await database().query("UPDATE users SET daily_token_limit = 200000 WHERE id = ?", [u.id]);
    expect(await checkQuota({ ...u, daily_token_limit: 200000 })).toEqual({ overQuota: false });
  });

  it("全站费用到上限后拒绝普通用户、放行管理员", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    const a = await createUser({ username: "ad", password: "secret123", nickname: "a", role: "admin" });
    await setSetting("global_daily_cost_cap", 1);
    await call(a.id, 10, 1.2);
    expect(await costToday()).toBeCloseTo(1.2);
    await expect(checkQuota(u)).rejects.toMatchObject({ code: "GLOBAL_BUDGET_EXCEEDED" });
    expect(await checkQuota(a)).toEqual({ overQuota: false });
  });
});
