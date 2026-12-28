// 炸金花默认配置。数据库 settings 表里的 zjh_config（JSON）可以覆盖其中任意一项
export type LevelKey = "easy" | "normal" | "hard" | "hell";
export type ThinkMode = "off" | "limited" | "max";
export type Level = {
  label: string; desc: string; think: ThinkMode; timeoutMs: number;
  odds: boolean; // 告诉模型胜率和赔率
  tips: boolean; // 给出角色的打法技巧和通用技巧
  habits: boolean; // 每个人近期的诈唬、弃牌、加注习惯
  lines: boolean; // 真人最近几次亮牌时的下注路线
  adminOnly: boolean;
};
export type ThinkRule = { match: string; off: Record<string, unknown>; limited: Record<string, unknown>; max: Record<string, unknown> };
export type ZjhConfig = {
  levels: Record<LevelKey, Level>;
  thinking: ThinkRule[];
  defaults: { level: LevelKey; chips: number; ante: number; maxRounds: number; picks: string[]; playerName: string };
  options: { chips: number[]; ante: number[]; maxRounds: number[] };
  multiples: number[];
  compareFromRound: number;
  retryTimeoutMs: number; // 首次失败后，关思考重试的时限
  waitMs: number; // 单个请求最多等模型多久，超过就让页面继续轮询
};

export const LEVEL_KEYS: LevelKey[] = ["easy", "normal", "hard", "hell"];

export const DEFAULT_CONFIG: ZjhConfig = {
  levels: {
    easy: { label: "轻松", desc: "凭感觉打牌", think: "off", timeoutMs: 9000, odds: false, tips: false, habits: false, lines: false, adminOnly: false },
    normal: { label: "标准", desc: "会算胜率，有套路", think: "off", timeoutMs: 9000, odds: true, tips: true, habits: false, lines: false, adminOnly: false },
    hard: { label: "高手", desc: "思考更深，记得你的习惯", think: "limited", timeoutMs: 26000, odds: true, tips: true, habits: true, lines: false, adminOnly: true },
    hell: { label: "地狱", desc: "思考全开，专门研究你", think: "max", timeoutMs: 58000, odds: true, tips: true, habits: true, lines: true, adminOnly: true },
  },
  // 各家开关思考的参数不同，自上而下取第一条匹配的；取值来自 2026-12-28 实测
  thinking: [
    { match: "^doubao", off: { thinking: { type: "disabled" } }, limited: { reasoning_effort: "medium" }, max: { reasoning_effort: "high" } },
    { match: "^deepseek", off: { thinking: { type: "disabled" } }, limited: { reasoning_effort: "low" }, max: { reasoning_effort: "max" } },
    { match: "^qwen", off: { enable_thinking: false }, limited: { enable_thinking: true, thinking_budget: 500 }, max: { enable_thinking: true, thinking_budget: 3000 } },
    { match: ".", off: { thinking: { type: "disabled" } }, limited: { reasoning_effort: "low" }, max: { reasoning_effort: "high" } },
  ],
  defaults: { level: "normal", chips: 1000, ante: 10, maxRounds: 10, picks: ["darouhe", "dizhu", "xiaobaizi", "taomei"], playerName: "老板" },
  options: { chips: [500, 1000, 3000, 10000], ante: [5, 10, 20, 50], maxRounds: [6, 10, 15] },
  multiples: [1, 2, 5, 10],
  compareFromRound: 2,
  retryTimeoutMs: 10000,
  waitMs: 20000,
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export function mergeConfig<T>(base: T, patch: unknown): T {
  if (!isObj(base) || !isObj(patch)) return (patch === undefined ? base : patch) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = k in base ? mergeConfig(base[k], v) : v;
  return out as T;
}

export function thinkingParams(cfg: ZjhConfig, model: string, mode: ThinkMode): Record<string, unknown> {
  return cfg.thinking.find((r) => new RegExp(r.match, "i").test(model))?.[mode] ?? {};
}
