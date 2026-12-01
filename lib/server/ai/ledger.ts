import { database } from "../db";
import type { Purpose } from "./repo";

export async function recordCall(c: {
  userId: number; appCode: string; purpose: Purpose; providerId: number | null; model: string;
  inputTokens: number; outputTokens: number; cost: number; durationMs: number; status: "ok" | "error" | "timeout"; overQuota: boolean;
}) {
  await database().query(
    `INSERT INTO ai_calls (user_id, app_code, purpose, provider_id, model, input_tokens, output_tokens, cost, duration_ms, status, over_quota)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.userId, c.appCode, c.purpose, c.providerId, c.model, c.inputTokens, c.outputTokens, c.cost, c.durationMs, c.status, c.overQuota ? 1 : 0],
  );
}

export async function callsSummary(date: string) {
  const [rows] = await database().query<any[]>(
    "SELECT COUNT(*) AS n, COALESCE(SUM(input_tokens + output_tokens), 0) AS t, COALESCE(SUM(cost), 0) AS c FROM ai_calls WHERE DATE(created_at) = ?",
    [date],
  );
  return { count: Number(rows[0].n), tokens: Number(rows[0].t), cost: Number(rows[0].c) };
}

export async function listCalls(date: string, limit = 100) {
  const [rows] = await database().query<any[]>(
    `SELECT DATE_FORMAT(c.created_at, '%H:%i:%s') AS time, u.nickname AS username, c.app_code, c.purpose, c.model,
            c.input_tokens + c.output_tokens AS tokens, c.cost, c.status
       FROM ai_calls c JOIN users u ON u.id = c.user_id WHERE DATE(c.created_at) = ? ORDER BY c.id DESC LIMIT ?`,
    [date, limit],
  );
  return rows.map((r) => ({ time: r.time, username: r.username, appCode: r.app_code, purpose: r.purpose, model: r.model, tokens: Number(r.tokens), cost: Number(r.cost), status: r.status }));
}

// 某用户当日调用明细：按应用 + 用途汇总次数与 Token
export async function callsByUser(userId: number, date: string) {
  const [rows] = await database().query<any[]>(
    `SELECT COALESCE(a.name, c.app_code) AS app, c.purpose, COUNT(*) AS n, COALESCE(SUM(c.input_tokens + c.output_tokens), 0) AS t
       FROM ai_calls c LEFT JOIN apps a ON a.code = c.app_code
      WHERE c.user_id = ? AND DATE(c.created_at) = ? GROUP BY c.app_code, c.purpose ORDER BY t DESC`,
    [userId, date],
  );
  return rows.map((r) => ({ app: String(r.app), purpose: r.purpose, count: Number(r.n), tokens: Number(r.t) }));
}
