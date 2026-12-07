// 留言板：所有登录用户可见可写，管理后台标记处理状态
import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import { HttpError } from "./errors";

export type FeedbackRow = { id: number; userId: number; nickname: string; content: string; status: "open" | "done"; createdAt: string };

const mapRow = (r: any): FeedbackRow => ({ id: r.id, userId: r.user_id, nickname: r.nickname, content: r.content, status: r.status, createdAt: r.created_at });

export async function listFeedback(opts: { status?: "open" | "done"; limit?: number } = {}): Promise<FeedbackRow[]> {
  const cond = opts.status ? "WHERE f.status = ?" : "";
  const args: unknown[] = opts.status ? [opts.status] : [];
  const [rows] = await database().query<any[]>(
    `SELECT f.id, f.user_id, u.nickname, f.content, f.status, f.created_at
     FROM feedback f JOIN users u ON u.id = f.user_id ${cond} ORDER BY f.id DESC LIMIT ?`,
    [...args, opts.limit ?? 100],
  );
  return rows.map(mapRow);
}

export async function createFeedback(userId: number, content: string): Promise<FeedbackRow> {
  const text = content.trim();
  if (!text || text.length > 2000) throw new HttpError(400, "INVALID_CONTENT", "留言内容需在 1-2000 字之间");
  const db = database();
  const [[cnt]] = await db.query<any[]>("SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 HOUR", [userId]);
  if (Number(cnt.n) >= 5) throw new HttpError(429, "FEEDBACK_RATE_LIMIT", "留言太频繁，一小时后再试");
  const [r] = await db.query<ResultSetHeader>("INSERT INTO feedback (user_id, content) VALUES (?, ?)", [userId, text]);
  const [rows] = await db.query<any[]>(
    "SELECT f.id, f.user_id, u.nickname, f.content, f.status, f.created_at FROM feedback f JOIN users u ON u.id = f.user_id WHERE f.id = ?",
    [r.insertId],
  );
  return mapRow(rows[0]);
}

export async function setFeedbackStatus(id: number, status: "open" | "done"): Promise<void> {
  const [r] = await database().query<ResultSetHeader>("UPDATE feedback SET status = ? WHERE id = ?", [status, id]);
  if (!r.affectedRows) throw new HttpError(404, "NOT_FOUND");
}
