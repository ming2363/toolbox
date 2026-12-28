import { database } from "@/lib/server/db";

const TABLES = ["ai_calls", "ai_routes", "ai_providers", "login_attempts", "mbti_tests", "zjh_hands", "zjh_games", "horoscope_fortunes", "horoscope_prefs", "horoscope_chats", "events", "feedback", "sessions", "users"];

// 清空业务表并恢复默认设置与应用登记
export async function resetDb(): Promise<void> {
  const db = database();
  for (const t of TABLES) await db.query(`DELETE FROM ${t}`);
  await db.query("UPDATE settings SET v = '100000' WHERE k = 'default_daily_tokens'");
  await db.query("UPDATE settings SET v = '50' WHERE k = 'global_daily_cost_cap'");
  await db.query("DELETE FROM settings WHERE k = 'user_allowed_models'");
  await db.query("DELETE FROM settings WHERE k = 'zjh_config'");
  await db.query("DELETE FROM zjh_characters WHERE code REGEXP '^c[0-9a-f]{10}$'"); // 只清用例新建的角色
  await db.query("UPDATE apps SET secret_hash = NULL");
}
