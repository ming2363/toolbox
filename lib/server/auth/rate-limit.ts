import { database } from "../db";

const WINDOW_MIN = 15;
const MAX_PER_USER = 5;
const MAX_PER_IP = 20;

// 统计窗口内的失败次数；超过阈值时返回剩余锁定秒数（以窗口内最早一次失败计）
async function failures(col: "username" | "ip", value: string, now: Date) {
  const since = new Date(now.getTime() - WINDOW_MIN * 60_000);
  const [rows] = await database().query<any[]>(
    `SELECT COUNT(*) AS n, MIN(created_at) AS first FROM login_attempts WHERE ${col} = ? AND success = 0 AND created_at > ? AND created_at <= ?`,
    [value, since, now],
  );
  return { n: Number(rows[0].n), first: rows[0].first ? new Date(rows[0].first) : null };
}

export async function checkLoginAllowed(username: string, ip: string, now = new Date()) {
  for (const [col, value, max] of [["username", username, MAX_PER_USER], ["ip", ip, MAX_PER_IP]] as const) {
    const f = await failures(col, value, now);
    if (f.n >= max && f.first) {
      const until = f.first.getTime() + WINDOW_MIN * 60_000;
      return { allowed: false as const, retryAfterSec: Math.max(1, Math.ceil((until - now.getTime()) / 1000)) };
    }
  }
  return { allowed: true as const };
}

export async function recordLoginAttempt(username: string, ip: string, success: boolean, now = new Date()) {
  // DATETIME 只到秒且会四舍五入，这里向下截断到整秒，避免记录时间落到"未来"而漏算
  const at = new Date(Math.floor(now.getTime() / 1000) * 1000);
  await database().query("INSERT INTO login_attempts (username, ip, success, created_at) VALUES (?, ?, ?, ?)", [username, ip, success ? 1 : 0, at]);
}
