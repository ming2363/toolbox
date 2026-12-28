import type { LevelKey } from "@/lib/zjh/config";
import type { GameView } from "@/lib/zjh/view";

export type CharacterCard = { id: number; code: string; name: string; tagline: string; avatar: string; color: string; enabled: boolean; persona?: string; tips?: string; model?: string };
export type Stats = { hands: number; wins: number; net: number; biggest: number; bestType: number; curve: number[]; rivals: { key: string; name: string; hands: number; beatMe: number; net: number }[] };
export type Setup = {
  isAdmin: boolean; currentGameId: number | null; stats: Stats; characters: CharacterCard[]; models: { model: string }[];
  defaults: { level: LevelKey; chips: number; ante: number; maxRounds: number; picks: string[]; playerName: string };
  options: { chips: number[]; ante: number[]; maxRounds: number[] };
  levels: { key: LevelKey; label: string; desc: string }[];
};
export type StepView = GameView & { pending?: boolean };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const r = await fetch(`/api/zjh${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await r.json().catch(() => null)) ?? {};
  if (r.status === 401) { location.href = "/login?redirect=/zjh"; return new Promise<never>(() => {}); } // 正在跳转，别再报错
  if (!r.ok) throw new ApiError(r.status, data.message && data.message !== data.code ? data.message : "没有成功，请再试一次");
  return data as T;
}
