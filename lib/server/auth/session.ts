import crypto from "node:crypto";
import { database } from "../db";
import type { UserRow } from "../users";

export const SESSION_TTL_DAYS = 180;
const DAY = 86_400_000;
const RENEW_AFTER = DAY;

function sha256(s: string) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export async function createSession(userId: number, meta: { userAgent?: string; ip?: string }, now = new Date()) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * DAY);
  await database().query(
    "INSERT INTO sessions (user_id, token_hash, expires_at, last_renewed_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, sha256(token), expiresAt, now, meta.userAgent?.slice(0, 255) ?? null, meta.ip ?? null],
  );
  return { token, expiresAt };
}

// 校验会话；过期、用户禁用返回 null；超过 1 天未续期则顺带续期
export async function verifySession(token: string, now = new Date()): Promise<{ user: UserRow; renewed: boolean; expiresAt: Date } | null> {
  if (!token) return null;
  const [rows] = await database().query<any[]>(
    `SELECT s.id AS sid, s.expires_at, s.last_renewed_at,
            u.id, u.username, u.nickname, u.role, u.status, u.daily_token_limit, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    [sha256(token)],
  );
  const r = rows[0];
  if (!r || new Date(r.expires_at) <= now || r.status !== "active") return null;
  const user: UserRow = {
    id: r.id, username: r.username, nickname: r.nickname, role: r.role,
    status: r.status, daily_token_limit: r.daily_token_limit, created_at: r.created_at,
  };
  if (now.getTime() - new Date(r.last_renewed_at).getTime() > RENEW_AFTER) {
    const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * DAY);
    await database().query("UPDATE sessions SET expires_at = ?, last_renewed_at = ? WHERE id = ?", [expiresAt, now, r.sid]);
    return { user, renewed: true, expiresAt };
  }
  return { user, renewed: false, expiresAt: new Date(r.expires_at) };
}

export async function revokeSession(token: string) {
  await database().query("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
}

export async function revokeAllSessions(userId: number, exceptToken?: string) {
  if (exceptToken) {
    await database().query("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [userId, sha256(exceptToken)]);
  } else {
    await database().query("DELETE FROM sessions WHERE user_id = ?", [userId]);
  }
}
