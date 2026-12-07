// 全站埋点：三系统客户端自动采集页面浏览与点击，统一落库；管理后台看板与明细
import { z } from "zod";
import { database } from "./db";
import { HttpError } from "./errors";

const EventItem = z.object({
  name: z.enum(["page_view", "click"]),
  path: z.string().min(1).max(255),
  label: z.string().max(120).optional(),
  props: z.record(z.string(), z.unknown()).optional(),
});
export const EventsBody = z.object({ events: z.array(EventItem).min(1).max(50) });
export type EventInput = z.infer<typeof EventItem>;

export async function recordEvents(app: string, userId: number | null, events: EventInput[]): Promise<void> {
  const values = events.map((e) => [app, userId, e.name, e.path, e.label ?? null, e.props ? JSON.stringify(e.props) : null]);
  await database().query("INSERT INTO events (app, user_id, name, path, label, props) VALUES ?", [values]);
}

const APP_NAMES: Record<string, string> = { toolbox: "百宝箱", health: "健康小助手", fate: "知命" };
export const appName = (code: string) => APP_NAMES[code] ?? code;

// 看板汇总：按应用 PV/UV/点击、每日趋势、热门页面与高频操作
export async function analyticsSummary(days: number) {
  const db = database();
  const since = new Date(Date.now() - (days - 1) * 86400e3);
  since.setHours(0, 0, 0, 0);
  const [apps] = await db.query<any[]>(
    `SELECT app,
       SUM(name = 'page_view') AS pv,
       COUNT(DISTINCT CASE WHEN name = 'page_view' THEN user_id END) AS uv,
       SUM(name = 'click') AS clicks,
       SUM(name = 'page_view' AND DATE(created_at) = CURDATE()) AS pvToday,
       COUNT(DISTINCT CASE WHEN name = 'page_view' AND DATE(created_at) = CURDATE() THEN user_id END) AS uvToday
     FROM events WHERE created_at >= ? GROUP BY app ORDER BY pv DESC`,
    [since],
  );
  const [daily] = await db.query<any[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, app, SUM(name = 'page_view') AS pv, COUNT(DISTINCT CASE WHEN name = 'page_view' THEN user_id END) AS uv
     FROM events WHERE created_at >= ? GROUP BY d, app ORDER BY d`,
    [since],
  );
  const [pages] = await db.query<any[]>(
    `SELECT app, path, MAX(label) AS title, COUNT(*) AS pv FROM events
     WHERE name = 'page_view' AND created_at >= ? GROUP BY app, path ORDER BY pv DESC LIMIT 10`,
    [since],
  );
  const [actions] = await db.query<any[]>(
    `SELECT app, label, path, COUNT(*) AS n FROM events
     WHERE name = 'click' AND label IS NOT NULL AND label <> '' AND created_at >= ? GROUP BY app, label, path ORDER BY n DESC LIMIT 10`,
    [since],
  );
  const num = (r: any) => ({ ...r, pv: Number(r.pv), uv: Number(r.uv), clicks: Number(r.clicks ?? 0), pvToday: Number(r.pvToday ?? 0), uvToday: Number(r.uvToday ?? 0) });
  return {
    days,
    apps: apps.map(num),
    daily: daily.map((r) => ({ date: r.d, app: r.app, pv: Number(r.pv), uv: Number(r.uv) })),
    pages: pages.map((r) => ({ app: r.app, path: r.path, title: r.title, pv: Number(r.pv) })),
    actions: actions.map((r) => ({ app: r.app, label: r.label, path: r.path, n: Number(r.n) })),
  };
}

export type EventFilters = { app?: string; name?: string; userId?: number; q?: string; from?: string; to?: string; page: number };

// 明细：多条件筛选＋分页，附带用户昵称与点击附加信息
export async function listEvents(f: EventFilters) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.app) { where.push("e.app = ?"); args.push(f.app); }
  if (f.name) { where.push("e.name = ?"); args.push(f.name); }
  if (f.userId) { where.push("e.user_id = ?"); args.push(f.userId); }
  if (f.q) { where.push("(e.path LIKE ? OR e.label LIKE ?)"); args.push(`%${f.q}%`, `%${f.q}%`); }
  if (f.from) { where.push("e.created_at >= ?"); args.push(`${f.from} 00:00:00`); }
  if (f.to) { where.push("e.created_at <= ?"); args.push(`${f.to} 23:59:59`); }
  const cond = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const db = database();
  const [[cnt]] = await db.query<any[]>(`SELECT COUNT(*) AS n FROM events e ${cond}`, args);
  const size = 50;
  const [rows] = await db.query<any[]>(
    `SELECT e.id, e.app, e.user_id, u.nickname, e.name, e.path, e.label, e.props, e.created_at
     FROM events e LEFT JOIN users u ON u.id = e.user_id ${cond} ORDER BY e.id DESC LIMIT ? OFFSET ?`,
    [...args, size, (f.page - 1) * size],
  );
  return {
    total: Number(cnt.n), page: f.page, pageSize: size,
    events: rows.map((r) => ({ id: r.id, app: r.app, userId: r.user_id, nickname: r.nickname, name: r.name, path: r.path, label: r.label, props: typeof r.props === "string" ? JSON.parse(r.props) : r.props, createdAt: r.created_at })),
  };
}

export function parseDays(v: string | null): number {
  const n = Number(v ?? 7);
  if (![7, 30].includes(n)) throw new HttpError(400, "INVALID_INPUT");
  return n;
}
