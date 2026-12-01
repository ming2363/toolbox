import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import { hashPassword } from "./auth/password";
import { revokeAllSessions } from "./auth/session";
import { usedTokensToday, userLimit } from "./ai/quota";

export type Role = "admin" | "user";
export type UserRow = {
  id: number; username: string; nickname: string; role: Role;
  status: "active" | "disabled"; daily_token_limit: number | null; created_at: Date;
};
const COLS = "id, username, nickname, role, status, daily_token_limit, created_at";

export async function createUser(input: { username: string; password: string; nickname: string; role?: Role }): Promise<UserRow> {
  const hash = await hashPassword(input.password);
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO users (username, password_hash, nickname, role) VALUES (?, ?, ?, ?)",
    [input.username, hash, input.nickname, input.role ?? "user"],
  );
  return (await findUserById(r.insertId))!;
}

export async function findUserById(id: number): Promise<UserRow | null> {
  const [rows] = await database().query<any[]>(`SELECT ${COLS} FROM users WHERE id = ?`, [id]);
  return rows[0] ?? null;
}

export async function findUserByUsername(username: string): Promise<(UserRow & { password_hash: string }) | null> {
  const [rows] = await database().query<any[]>(`SELECT ${COLS}, password_hash FROM users WHERE username = ?`, [username]);
  return rows[0] ?? null;
}

export async function updateNickname(userId: number, nickname: string) {
  await database().query("UPDATE users SET nickname = ? WHERE id = ?", [nickname, userId]);
}

export async function updatePassword(userId: number, newPassword: string) {
  await database().query("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(newPassword), userId]);
}

export async function listUsers(q?: string) {
  const like = `%${q ?? ""}%`;
  const [rows] = await database().query<any[]>(`SELECT ${COLS} FROM users WHERE username LIKE ? OR nickname LIKE ? ORDER BY id`, [like, like]);
  // dailyTokenLimit：单独设置的值（可空，表示跟随默认）；limit：生效值
  return Promise.all((rows as UserRow[]).map(async (u) => ({ ...u, dailyTokenLimit: u.daily_token_limit ?? null, usedTokens: await usedTokensToday(u.id), limit: await userLimit(u) })));
}

export async function updateUserByAdmin(id: number, p: Partial<{ role: Role; status: "active" | "disabled"; dailyTokenLimit: number | null }>) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (p.role) { sets.push("role = ?"); vals.push(p.role); }
  if (p.status) { sets.push("status = ?"); vals.push(p.status); }
  if (p.dailyTokenLimit !== undefined) { sets.push("daily_token_limit = ?"); vals.push(p.dailyTokenLimit); }
  if (sets.length) await database().query(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
  if (p.status === "disabled") await revokeAllSessions(id);
}
