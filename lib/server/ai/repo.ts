import type { ResultSetHeader } from "mysql2";
import { database } from "../db";
import { decrypt, encrypt } from "../crypto/secret-box";
import { HttpError } from "../errors";

export type Purpose = "text" | "vision" | "search" | "embedding" | "rerank" | "asr" | "image";
export const PURPOSES: Purpose[] = ["vision", "text", "search", "embedding", "rerank", "asr", "image"];

export type ProviderKind = "openai" | "volc_asr";
export type ProviderView = { id: number; name: string; kind: ProviderKind; baseUrl: string; keyLast4: string; models: string[]; enabled: boolean };
const toView = (r: any): ProviderView => ({
  id: r.id, name: r.name, kind: r.kind, baseUrl: r.base_url, keyLast4: r.api_key_last4,
  models: typeof r.models === "string" ? JSON.parse(r.models) : r.models, enabled: !!r.enabled,
});

export async function listProviders(): Promise<ProviderView[]> {
  const [rows] = await database().query<any[]>("SELECT id, name, kind, base_url, api_key_last4, models, enabled FROM ai_providers ORDER BY id");
  return rows.map(toView);
}

export async function createProvider(i: { name: string; kind?: ProviderKind; baseUrl: string; apiKey: string; models: string[] }): Promise<ProviderView> {
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO ai_providers (name, kind, base_url, api_key_enc, api_key_last4, models) VALUES (?, ?, ?, ?, ?, ?)",
    [i.name, i.kind ?? "openai", i.baseUrl.replace(/\/+$/, ""), encrypt(i.apiKey), i.apiKey.slice(-4), JSON.stringify(i.models)],
  );
  return (await listProviders()).find((p) => p.id === r.insertId)!;
}

export async function updateProvider(id: number, p: Partial<{ name: string; kind: ProviderKind; baseUrl: string; apiKey: string; models: string[]; enabled: boolean }>) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (p.name !== undefined) { sets.push("name = ?"); vals.push(p.name); }
  if (p.kind !== undefined) { sets.push("kind = ?"); vals.push(p.kind); }
  if (p.baseUrl !== undefined) { sets.push("base_url = ?"); vals.push(p.baseUrl.replace(/\/+$/, "")); }
  if (p.apiKey) { sets.push("api_key_enc = ?", "api_key_last4 = ?"); vals.push(encrypt(p.apiKey), p.apiKey.slice(-4)); }
  if (p.models !== undefined) { sets.push("models = ?"); vals.push(JSON.stringify(p.models)); }
  if (p.enabled !== undefined) { sets.push("enabled = ?"); vals.push(p.enabled ? 1 : 0); }
  if (!sets.length) return;
  await database().query(`UPDATE ai_providers SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
}

export type RouteView = { id: number; purpose: Purpose; providerId: number; providerName: string; model: string; label: string; isDefault: boolean; sort: number; inputPrice: number; outputPrice: number };

const toRouteView = (r: any): RouteView => ({
  id: r.id, purpose: r.purpose, providerId: r.provider_id, providerName: r.name, model: r.model, label: r.label, isDefault: !!r.is_default, sort: r.sort,
  inputPrice: Number(r.input_price), outputPrice: Number(r.output_price),
});

export async function listRoutes(): Promise<RouteView[]> {
  const [rows] = await database().query<any[]>(
    "SELECT r.id, r.purpose, r.provider_id, p.name, r.model, r.label, r.is_default, r.sort, r.input_price, r.output_price FROM ai_routes r JOIN ai_providers p ON p.id = r.provider_id ORDER BY r.purpose, r.is_default DESC, r.sort, r.id",
  );
  return rows.map(toRouteView);
}

export type RouteInput = { purpose: Purpose; providerId: number; model: string; label?: string; inputPrice: number; outputPrice: number; sort?: number };

// 同一用途的第一个模型自动设为默认
export async function createRoute(r: RouteInput): Promise<RouteView> {
  const conn = database();
  const [[first]] = await conn.query<any[]>("SELECT COUNT(*) AS n FROM ai_routes WHERE purpose = ?", [r.purpose]);
  const [res] = await conn.query<ResultSetHeader>(
    "INSERT INTO ai_routes (purpose, provider_id, model, label, is_default, sort, input_price, output_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [r.purpose, r.providerId, r.model, r.label || r.model, Number(first.n) === 0 ? 1 : 0, r.sort ?? 0, r.inputPrice, r.outputPrice],
  );
  return (await listRoutes()).find((x) => x.id === res.insertId)!;
}

export async function updateRoute(id: number, patch: Partial<Omit<RouteInput, "purpose">>) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.providerId !== undefined) { sets.push("provider_id = ?"); vals.push(patch.providerId); }
  if (patch.model !== undefined) { sets.push("model = ?"); vals.push(patch.model); }
  if (patch.label !== undefined) { sets.push("label = ?"); vals.push(patch.label || patch.model || ""); }
  if (patch.inputPrice !== undefined) { sets.push("input_price = ?"); vals.push(patch.inputPrice); }
  if (patch.outputPrice !== undefined) { sets.push("output_price = ?"); vals.push(patch.outputPrice); }
  if (patch.sort !== undefined) { sets.push("sort = ?"); vals.push(patch.sort); }
  if (!sets.length) return;
  await database().query(`UPDATE ai_routes SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
}

// 删的是默认模型时，把同用途 sort、id 最小的那个设为默认
export async function deleteRoute(id: number) {
  const conn = database();
  const [[row]] = await conn.query<any[]>("SELECT purpose, is_default FROM ai_routes WHERE id = ?", [id]);
  if (!row) return;
  await conn.query("DELETE FROM ai_routes WHERE id = ?", [id]);
  if (row.is_default) {
    await conn.query(
      "UPDATE ai_routes SET is_default = 1 WHERE id = (SELECT id FROM (SELECT id FROM ai_routes WHERE purpose = ? ORDER BY sort, id LIMIT 1) AS x)",
      [row.purpose],
    );
  }
}

export async function setDefaultRoute(id: number) {
  const conn = await database().getConnection();
  await conn.beginTransaction();
  try {
    const [[row]] = await conn.query<any[]>("SELECT purpose FROM ai_routes WHERE id = ? FOR UPDATE", [id]);
    if (!row) throw new HttpError(404, "NOT_FOUND");
    await conn.query("UPDATE ai_routes SET is_default = 0 WHERE purpose = ?", [row.purpose]);
    await conn.query("UPDATE ai_routes SET is_default = 1 WHERE id = ?", [id]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

const toTarget = (r: any) => ({ providerId: r.provider_id as number, kind: r.kind as ProviderKind, baseUrl: r.base_url as string, apiKey: decrypt(r.api_key_enc), model: r.model as string, inputPrice: Number(r.input_price), outputPrice: Number(r.output_price) });
export type Target = ReturnType<typeof toTarget>;

// 网关按这个顺序尝试：指定的模型 → 默认模型 → 其余按 sort、id；去重；只取启用的供应商
export async function resolveTargets(purpose: Purpose, model?: string): Promise<Target[]> {
  const [rows] = await database().query<any[]>(
    `SELECT r.provider_id, p.kind, p.base_url, p.api_key_enc, r.model, r.label, r.is_default, r.input_price, r.output_price
       FROM ai_routes r JOIN ai_providers p ON p.id = r.provider_id
      WHERE r.purpose = ? AND p.enabled = 1
      ORDER BY r.is_default DESC, r.sort, r.id`,
    [purpose],
  );
  if (!rows.length) throw new HttpError(503, "ROUTE_NOT_CONFIGURED");
  if (model && !rows.some((r) => r.model === model)) throw new HttpError(400, "MODEL_NOT_ALLOWED");
  const ordered = model ? [rows.find((r) => r.model === model)!, ...rows.filter((r) => r.model !== model)] : rows;
  return ordered.map(toTarget);
}

// 还没改的调用方用：返回该用途的默认模型
export async function resolveRoute(purpose: Purpose) {
  return (await resolveTargets(purpose))[0]!;
}

// 给子应用的模型列表，不含 Key
export async function listModels(purpose: Purpose): Promise<{ model: string; label: string; isDefault: boolean }[]> {
  const [rows] = await database().query<any[]>(
    `SELECT r.model, r.label, r.is_default FROM ai_routes r JOIN ai_providers p ON p.id = r.provider_id
      WHERE r.purpose = ? AND p.enabled = 1 ORDER BY r.is_default DESC, r.sort, r.id`,
    [purpose],
  );
  return rows.map((r) => ({ model: r.model, label: r.label, isDefault: !!r.is_default }));
}

export async function getProviderKind(providerId: number): Promise<ProviderKind | null> {
  const [rows] = await database().query<any[]>("SELECT kind FROM ai_providers WHERE id = ?", [providerId]);
  return (rows[0]?.kind as ProviderKind | undefined) ?? null;
}

// 该供应商是否被 asr 以外的用途路由使用（改接口类型时用）
export async function providerBoundToNonAsr(providerId: number): Promise<boolean> {
  const [rows] = await database().query<any[]>("SELECT 1 FROM ai_routes WHERE provider_id = ? AND purpose <> 'asr' LIMIT 1", [providerId]);
  return rows.length > 0;
}

type SettingKey = "default_daily_tokens" | "global_daily_cost_cap" | "web_search_enabled";
const SETTING_DEFAULTS: Record<SettingKey, number> = {
  default_daily_tokens: 100000,
  global_daily_cost_cap: 20,
  web_search_enabled: 1,
};
export async function getSetting(k: SettingKey): Promise<number> {
  const [rows] = await database().query<any[]>("SELECT v FROM settings WHERE k = ?", [k]);
  return rows[0] ? Number(rows[0].v) : SETTING_DEFAULTS[k];
}
export async function setSetting(k: SettingKey, v: number) {
  await database().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, String(v)]);
}

// 普通用户可用的文字/视觉模型白名单（管理员不受限）；返回 null 表示未配置=不限制，生产由迁移种子化为三个平价模型
export async function getUserModels(): Promise<string[] | null> {
  const [rows] = await database().query<any[]>("SELECT v FROM settings WHERE k = 'user_allowed_models'");
  if (!rows[0]) return null;
  try {
    const arr = JSON.parse(rows[0].v);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
}
export async function setUserModels(models: string[]) {
  const list = [...new Set(models.map((m) => m.trim()).filter(Boolean))];
  await database().query("INSERT INTO settings (k, v) VALUES ('user_allowed_models', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [JSON.stringify(list)]);
}

// 按用途批量同步该供应商下开放给用户选择的模型列表：保留已有单价/显示名，新增用默认名，取消勾选的移除，并保证默认模型有效
export async function syncRoutesForPurpose(i: {
  purpose: Purpose;
  providerId: number;
  models: string[];
  defaultModel?: string;
}): Promise<RouteView[]> {
  const wanted = [...new Set(i.models.map((m) => m.trim()).filter(Boolean))];
  const conn = await database().getConnection();
  await conn.beginTransaction();
  try {
    const [existing] = await conn.query<any[]>(
      "SELECT id, model, is_default, sort FROM ai_routes WHERE purpose = ? AND provider_id = ? FOR UPDATE",
      [i.purpose, i.providerId],
    );
    const byModel = new Map(existing.map((r) => [r.model as string, r]));
    const wantedSet = new Set(wanted);

    // 移除未勾选的模型
    const toDelete = existing.filter((r) => !wantedSet.has(r.model)).map((r) => r.id as number);
    if (toDelete.length) {
      await conn.query("DELETE FROM ai_routes WHERE id IN (?)", [toDelete]);
    }

    // 新增勾选的模型
    let maxSort = existing.reduce((m, r) => Math.max(m, Number(r.sort) || 0), 0);
    for (const model of wanted) {
      if (!byModel.has(model)) {
        maxSort += 10;
        await conn.query(
          "INSERT INTO ai_routes (purpose, provider_id, model, label, is_default, sort, input_price, output_price) VALUES (?, ?, ?, ?, 0, ?, 0, 0)",
          [i.purpose, i.providerId, model, model, maxSort],
        );
      }
    }

    // 处理默认模型：若显式指定且仍在当前用途里则切换；否则若无默认则选排序最前的
    const [allRows] = await conn.query<any[]>(
      "SELECT id, model, is_default FROM ai_routes WHERE purpose = ? ORDER BY is_default DESC, sort, id",
      [i.purpose],
    );
    if (allRows.length) {
      const targetDef = i.defaultModel
        ? allRows.find((r) => r.model === i.defaultModel)
        : allRows.find((r) => r.is_default) ?? allRows[0];
      if (targetDef) {
        await conn.query("UPDATE ai_routes SET is_default = 0 WHERE purpose = ?", [i.purpose]);
        await conn.query("UPDATE ai_routes SET is_default = 1 WHERE id = ?", [targetDef.id]);
      }
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  return listRoutes();
}
