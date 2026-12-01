import { database } from "../db";
import type { UserRow } from "../users";
import { HttpError } from "../errors";
import { getSetting } from "./repo";

// 当日（北京时间）已用 Token
export async function usedTokensToday(userId: number): Promise<number> {
  const [rows] = await database().query<any[]>(
    "SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS n FROM ai_calls WHERE user_id = ? AND created_at >= CURDATE()",
    [userId],
  );
  return Number(rows[0].n);
}

// 用户每日上限：管理员不限（null）；单独设置优先，否则用全局默认
export async function userLimit(user: Pick<UserRow, "role" | "daily_token_limit">): Promise<number | null> {
  if (user.role === "admin") return null;
  if (user.daily_token_limit != null) return user.daily_token_limit;
  const [rows] = await database().query<any[]>("SELECT v FROM settings WHERE k = 'default_daily_tokens'");
  return Number(rows[0]?.v ?? 100000);
}

export function costOf(inTok: number, outTok: number, inPrice: number, outPrice: number): number {
  return Math.round(((inTok * inPrice + outTok * outPrice) / 1_000_000) * 1e6) / 1e6;
}

export async function costToday(): Promise<number> {
  const [rows] = await database().query<any[]>("SELECT COALESCE(SUM(cost), 0) AS c FROM ai_calls WHERE created_at >= CURDATE()");
  return Number(rows[0].c);
}

// 只有全站费用上限会拦截；个人额度超了照常放行，返回 overQuota 供记账标记
export async function checkQuota(user: Pick<UserRow, "id" | "role" | "daily_token_limit">): Promise<{ overQuota: boolean }> {
  if (user.role === "admin") return { overQuota: false };
  if ((await costToday()) >= (await getSetting("global_daily_cost_cap"))) throw new HttpError(429, "GLOBAL_BUDGET_EXCEEDED");
  const limit = await userLimit(user);
  return { overQuota: limit != null && (await usedTokensToday(user.id)) >= limit };
}
