import crypto from "node:crypto";
import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import type { Role } from "./users";

export type AppView = {
  id: number; code: string; name: string; icon: string; entryUrl: string; widgetPath: string | null;
  description: string; sort: number; enabled: boolean; visibleRole: "all" | "admin"; hasSecret: boolean;
};
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const toView = (r: any): AppView => ({
  id: r.id, code: r.code, name: r.name, icon: r.icon, entryUrl: r.entry_url, widgetPath: r.widget_path,
  description: r.description, sort: r.sort, enabled: !!r.enabled, visibleRole: r.visible_role, hasSecret: !!r.secret_hash,
});

export async function listApps(opts: { forRole?: Role } = {}): Promise<AppView[]> {
  const [rows] = await database().query<any[]>("SELECT * FROM apps ORDER BY sort, id");
  const all = rows.map(toView);
  return opts.forRole ? all.filter((a) => a.visibleRole === "all" || opts.forRole === "admin") : all;
}

export async function createApp(i: { code: string; name: string; icon: string; entryUrl: string; widgetPath: string | null; description: string; sort: number }) {
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [i.code, i.name, i.icon, i.entryUrl, i.widgetPath, i.description, i.sort],
  );
  return r.insertId;
}

export async function updateApp(id: number, p: Partial<{ name: string; icon: string; entryUrl: string; widgetPath: string | null; description: string; sort: number; enabled: boolean; visibleRole: "all" | "admin" }>) {
  const map: Record<string, string> = { name: "name", icon: "icon", entryUrl: "entry_url", widgetPath: "widget_path", description: "description", sort: "sort", enabled: "enabled", visibleRole: "visible_role" };
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const [k, col] of Object.entries(map)) {
    const v = (p as Record<string, unknown>)[k];
    if (v !== undefined) { sets.push(`${col} = ?`); vals.push(typeof v === "boolean" ? (v ? 1 : 0) : v); }
  }
  if (sets.length) await database().query(`UPDATE apps SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
}

export async function resetAppSecret(id: number): Promise<string> {
  const secret = crypto.randomBytes(24).toString("base64url");
  await database().query("UPDATE apps SET secret_hash = ? WHERE id = ?", [sha(secret), id]);
  return secret;
}

export async function verifyAppCredential(code: string, secret: string): Promise<boolean> {
  const [rows] = await database().query<any[]>("SELECT secret_hash FROM apps WHERE code = ?", [code]);
  const h = rows[0]?.secret_hash;
  if (!h || !secret) return false;
  return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(sha(secret)));
}
