// 牌局存取与推进。洗牌和底牌只在这里，发给页面的数据一律经过 toView 过滤
import crypto from "node:crypto";
import type { ResultSetHeader } from "mysql2";
import { z } from "zod";
import { database } from "../db";
import { HttpError } from "../errors";
import type { UserRow } from "../users";
import { evaluate, shuffle } from "@/lib/zjh/cards";
import { act, contenders, legalActions, RuleError, startHand, type Action, type Hand } from "@/lib/zjh/engine";
import { ruleAction } from "@/lib/zjh/bot";
import { DEFAULT_CONFIG, LEVEL_KEYS, mergeConfig, type ZjhConfig } from "@/lib/zjh/config";
import type { GameView, HandView, SeatView } from "@/lib/zjh/view";
import { applyDecision, dropPlans, ensurePlans, forgetPlan, planOf, type Decision } from "./brain";
import { logLine } from "./prompt";
import type { Character, Game, GameConfig, GameState } from "./types";

const ME = "me";

export async function loadConfig(): Promise<ZjhConfig> {
  const [rows] = await database().query<any[]>("SELECT v FROM settings WHERE k = 'zjh_config'");
  if (!rows[0]) return DEFAULT_CONFIG;
  try { return mergeConfig(DEFAULT_CONFIG, JSON.parse(rows[0].v)); } catch { return DEFAULT_CONFIG; }
}

/* ---------- 角色 ---------- */
const toChar = (r: any): Character => ({ id: r.id, code: r.code, name: r.name, tagline: r.tagline, persona: r.persona, tips: r.tips, model: r.model, avatar: r.avatar, color: r.color, sort: r.sort, enabled: !!r.enabled });
export async function listCharacters(): Promise<Character[]> {
  const [rows] = await database().query<any[]>("SELECT * FROM zjh_characters ORDER BY sort, id");
  return rows.map(toChar);
}
export const AVATARS = ["darouhe", "dizhu", "xiaobaizi", "emoge", "taomei", "hemu", "haiying", "xiaohei"];
export const characterSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(12), tagline: z.string().trim().max(24).default(""),
  persona: z.string().trim().min(1).max(500), tips: z.string().trim().max(800).default(""),
  model: z.string().trim().min(1).max(128), avatar: z.enum(AVATARS as [string, ...string[]]),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/), enabled: z.boolean().default(true),
});
export async function saveCharacter(c: z.infer<typeof characterSchema>) {
  const vals = [c.name, c.tagline, c.persona, c.tips, c.model, c.avatar, c.color, c.enabled ? 1 : 0];
  if (c.id) {
    const [r] = await database().query<ResultSetHeader>("UPDATE zjh_characters SET name=?, tagline=?, persona=?, tips=?, model=?, avatar=?, color=?, enabled=? WHERE id=?", [...vals, c.id]);
    if (!r.affectedRows) throw new HttpError(404, "NOT_FOUND");
    return;
  }
  await database().query(
    "INSERT INTO zjh_characters (name, tagline, persona, tips, model, avatar, color, enabled, code, sort) SELECT ?,?,?,?,?,?,?,?,?, COALESCE(MAX(sort),0)+10 FROM zjh_characters",
    [...vals, `c${crypto.randomBytes(5).toString("hex")}`],
  );
}

/* ---------- 牌局 ---------- */
export const newGameSchema = z.object({
  level: z.enum(LEVEL_KEYS as [string, ...string[]]),
  players: z.array(z.object({ code: z.string().max(32), level: z.enum(LEVEL_KEYS as [string, ...string[]]).optional() })).min(1).max(8),
  chips: z.number().int().min(100).max(1_000_000), ante: z.number().int().min(1).max(10_000), maxRounds: z.number().int().min(3).max(30),
  playerName: z.string().trim().min(1).max(8),
});

const toGame = (r: any): Game => ({ id: r.id, userId: r.user_id, status: r.status, version: r.version, config: typeof r.config === "string" ? JSON.parse(r.config) : r.config, state: JSON.parse(r.state) });
export async function loadGame(userId: number, id: number): Promise<Game> {
  const [rows] = await database().query<any[]>("SELECT * FROM zjh_games WHERE id = ? AND user_id = ?", [id, userId]);
  if (!rows[0]) throw new HttpError(404, "NOT_FOUND");
  return toGame(rows[0]);
}
export async function currentGameId(userId: number): Promise<number | null> {
  const [rows] = await database().query<any[]>("SELECT id FROM zjh_games WHERE user_id = ? AND status = 'playing' ORDER BY id DESC LIMIT 1", [userId]);
  return rows[0]?.id ?? null;
}
// 乐观锁：版本号对不上说明别的请求已经推进过，返回 false
async function save(g: Game, state: GameState): Promise<boolean> {
  const [r] = await database().query<ResultSetHeader>("UPDATE zjh_games SET state = ?, version = version + 1 WHERE id = ? AND version = ? AND status = 'playing'", [JSON.stringify(state), g.id, g.version]);
  if (!r.affectedRows) return false;
  g.version++;
  g.state = state;
  return true;
}

function deal(cfg: GameConfig, conf: ZjhConfig, chips: Record<string, number>, dealer: number, no: number): Hand {
  const people = [{ key: ME, name: cfg.playerName, human: true }, ...cfg.players.map((p) => ({ key: p.code, name: p.name, human: false }))];
  return startHand(
    people.map((p) => ({ ...p, chips: chips[p.key]! })),
    { ante: cfg.ante, multiples: conf.multiples, cap: cfg.ante * conf.raiseCap, maxRounds: cfg.maxRounds, compareFromRound: conf.compareFromRound },
    dealer % people.length, shuffle((m) => crypto.randomInt(m)), no,
  );
}

const levelAllowed = (conf: ZjhConfig, user: UserRow, k: keyof ZjhConfig["levels"]) => user.role === "admin" || !conf.levels[k].adminOnly;

export async function createGame(user: UserRow, input: z.infer<typeof newGameSchema>): Promise<number> {
  const conf = await loadConfig();
  const all = new Map((await listCharacters()).filter((c) => c.enabled).map((c) => [c.code, c]));
  if (new Set(input.players.map((p) => p.code)).size !== input.players.length || input.players.some((p) => !all.has(p.code))) throw new HttpError(400, "INVALID_PLAYERS");
  if (input.chips < input.ante * 10) throw new HttpError(400, "CHIPS_TOO_FEW", "筹码至少要有底注的 10 倍");
  const level = input.level as GameConfig["level"];
  const players = input.players.map((p) => {
    const c = all.get(p.code)!;
    return { code: c.code, name: c.name, avatar: c.avatar, color: c.color, level: (p.level ?? level) as GameConfig["level"] };
  });
  if (![level, ...players.map((p) => p.level)].every((k) => levelAllowed(conf, user, k))) throw new HttpError(403, "LEVEL_NOT_ALLOWED");
  const cfg: GameConfig = { level, chips: input.chips, ante: input.ante, maxRounds: input.maxRounds, playerName: input.playerName, players };
  const chips = Object.fromEntries([ME, ...players.map((p) => p.code)].map((k) => [k, input.chips]));
  const state: GameState = { hand: deal(cfg, conf, chips, crypto.randomInt(players.length + 1), 1), rebuys: {}, topups: [], habits: {}, lines: [] };
  const old = await currentGameId(user.id);
  if (old) dropPlans(old);
  const [r] = await database().query<ResultSetHeader>("INSERT INTO zjh_games (user_id, config, state) VALUES (?, ?, ?)", [user.id, JSON.stringify(cfg), JSON.stringify(state)]);
  // 先开新桌再散旧桌：连点两次也只会留下最新的一桌
  await database().query("UPDATE zjh_games SET status = 'ended' WHERE user_id = ? AND status = 'playing' AND id < ?", [user.id, r.insertId]);
  return r.insertId;
}

export async function endGame(userId: number, id: number) {
  await loadGame(userId, id);
  dropPlans(id);
  await database().query("UPDATE zjh_games SET status = 'ended' WHERE id = ? AND user_id = ?", [id, userId]);
}

// 一局打完：归纳每个人的习惯，记录战绩
function afterHand(g: Game, h: Hand): GameState {
  const st = g.state;
  const habits = { ...st.habits };
  // 只记亮过牌的：弃牌或把人吓跑的，对手不该知道底牌
  const shown = (i: number) => (h.result!.reason === "showdown" && contenders(h).includes(i)) || h.seen.some(([, t]) => t === i);
  h.seats.forEach((s, i) => {
    const mine = h.log.filter((e) => e.seat === i);
    const raises = mine.filter((e) => e.type === "raise").length;
    habits[s.key] = [...(habits[s.key] ?? []), {
      folded: s.status === "folded", raises, bluff: shown(i) && raises > 0 && evaluate(s.cards).type === 0,
    }].slice(-20);
  });
  const mine = h.log.filter((e) => e.seat === 0 && e.type !== "showdown").map((e) => logLine(h, e).slice(`0号${h.seats[0]!.name}`.length));
  const lines = !shown(0) || !mine.length ? st.lines : [...st.lines, `${h.result!.desc[0]}：${mine.join("、")}`].slice(-5);
  return { ...st, hand: h, habits, lines };
}
async function commit(g: Game, h: Hand): Promise<boolean> {
  const done = !!h.result;
  if (!(await save(g, done ? afterHand(g, h) : { ...g.state, hand: h }))) return false;
  if (done) {
    dropPlans(g.id);
    const r = h.result!;
    const detail = { winners: r.winners, reason: r.reason, seats: h.seats.map((s, i) => ({ key: s.key, name: s.name, cards: s.cards, desc: r.desc[i], delta: r.delta[i], status: s.status })) };
    await database().query(
      "INSERT IGNORE INTO zjh_hands (game_id, user_id, hand_no, level, user_delta, user_won, user_type, pot, detail) VALUES (?,?,?,?,?,?,?,?,?)",
      [g.id, g.userId, h.no, g.config.level, r.delta[0], r.winners.includes(0) ? 1 : 0, evaluate(h.seats[0]!.cards).type, r.pot, JSON.stringify(detail)],
    );
  }
  return true;
}

async function think(g: Game, user: UserRow) {
  if (g.state.hand.result || g.status !== "playing") return;
  const [conf, chars] = await Promise.all([loadConfig(), listCharacters()]);
  ensurePlans(g, new Map(chars.map((c) => [c.code, c])), conf, user);
  return conf;
}

export const actionSchema = z.object({ seq: z.number().int().min(0), type: z.enum(["look", "fold", "call", "raise", "compare", "allin"]), to: z.number().int().optional(), target: z.number().int().optional() });

export async function playerAct(user: UserRow, id: number, input: z.infer<typeof actionSchema>): Promise<GameView> {
  const g = await loadGame(user.id, id);
  const h = g.state.hand;
  if (g.status !== "playing") throw new HttpError(409, "GAME_ENDED", "这桌已经散了");
  if (h.seq !== input.seq || h.result || h.turn !== 0) return toView(g, user);
  let next: Hand;
  try { next = act(h, 0, input as Action); } catch (e) {
    if (e instanceof RuleError) throw new HttpError(400, "ILLEGAL_ACTION", e.message);
    throw e;
  }
  if (!(await commit(g, next))) return toView(await loadGame(user.id, id), user);
  await think(g, user); // 真人一行动，后面的对手立刻同时开始想
  return toView(g, user);
}

// 推进一个对手。模型还没想完时返回 pending，页面接着轮询
export async function step(user: UserRow, id: number, opts: { fast?: boolean } = {}): Promise<GameView & { pending?: boolean }> {
  let g = await loadGame(user.id, id);
  let h = g.state.hand;
  if (g.status !== "playing" || h.result || h.seats[h.turn]!.human) return toView(g, user);

  if (opts.fast) {
    // 真人已出局后的快进：剩下的由程序直接打完，不再调模型
    if (h.seats[0]!.status === "active") throw new HttpError(400, "STILL_PLAYING");
    // 可能正好和在途的一步撞上，以最新局面重来
    for (let k = 0; k < 5 && g.status === "playing" && !h.result; k++) {
      let x = h;
      while (!x.result) x = act(x, x.turn, ruleAction(x, x.turn), { rescue: true });
      if (await commit(g, x)) break;
      g = await loadGame(user.id, id);
      h = g.state.hand;
    }
    return toView(g, user);
  }

  const conf = (await think(g, user))!;
  const plan = planOf(g);
  let decision: Decision | null = null;
  if (plan) {
    const wait = Symbol("wait");
    let timer: NodeJS.Timeout;
    const got = await Promise.race([
      plan.promise.catch(() => null),
      new Promise<typeof wait>((r) => { timer = setTimeout(() => r(wait), conf.waitMs); }),
    ]).finally(() => clearTimeout(timer));
    if (got === wait) return { ...toView(g, user), pending: true };
    decision = got as Decision | null;
  }
  const next = applyDecision(h, decision);
  forgetPlan(g);
  return toView((await commit(g, next)) ? g : await loadGame(user.id, id), user);
}

export async function nextHand(user: UserRow, id: number, handNo: number): Promise<GameView> {
  const g = await loadGame(user.id, id);
  const h = g.state.hand;
  if (g.status !== "playing") throw new HttpError(409, "GAME_ENDED", "这桌已经散了");
  if (!h.result || h.no !== handNo) return toView(g, user);
  const conf = await loadConfig();
  const rebuys = { ...g.state.rebuys };
  const topups: string[] = [];
  const chips: Record<string, number> = {};
  for (const s of h.seats) {
    chips[s.key] = s.chips;
    if (s.chips < g.config.ante) {
      chips[s.key] = g.config.chips;
      rebuys[s.key] = (rebuys[s.key] ?? 0) + 1;
      topups.push(s.key);
    }
  }
  const state: GameState = { ...g.state, rebuys, topups, hand: deal(g.config, conf, chips, h.dealer + 1, h.no + 1) };
  if (!(await save(g, state))) return toView(await loadGame(user.id, id), user);
  await think(g, user);
  return toView(g, user);
}

/* ---------- 页面数据：只含真人该看到的 ---------- */
export function toView(g: Game, user: UserRow): GameView {
  const h = g.state.hand;
  const over = !!h.result;
  const mine = h.seats[0]!;
  // 比过牌就等于双方互相看过。闷着赢了比牌的先不亮，否则等于看了牌还付半价
  const open = mine.looked || mine.status !== "active";
  const known = new Set(h.seen.filter(([who]) => who === 0).map(([, t]) => t));
  const meta = new Map(g.config.players.map((p) => [p.code, p]));
  const seats: SeatView[] = h.seats.map((s, i) => {
    const show = over || (i === 0 ? s.looked || (open && known.size > 0) : open && known.has(i));
    const m = meta.get(s.key);
    return {
      i, key: s.key, name: s.name, human: s.human, chips: s.chips, bet: s.bet, looked: s.looked, status: s.status,
      avatar: m?.avatar ?? null, color: m?.color ?? "#D0312D", level: m?.level ?? null, rebuys: g.state.rebuys[s.key] ?? 0,
      cards: show ? s.cards : null, type: show ? evaluate(s.cards).type : null,
    };
  });
  const hand: HandView = {
    no: h.no, round: h.round, maxRounds: h.rules.maxRounds, ante: h.rules.ante, unit: h.unit, pot: h.pot, turn: over ? -1 : h.turn, dealer: h.dealer, seq: h.seq,
    // 内心想法、所用模型只在一局结束后公开
    log: h.log.map(({ think, model, ms, rescue, ...e }) => (over ? { ...e, think, model, ms, rescue } : e)),
    result: h.result, topups: g.state.topups, thinking: upcomingSeats(h),
  };
  return { id: g.id, version: g.version, status: g.status, level: g.config.level, startChips: g.config.chips, seats, hand, legal: mine.status === "active" && h.turn === 0 && !over ? legalActions(h, 0) : null, isAdmin: user.role === "admin" };
}
function upcomingSeats(h: Hand): number[] {
  const out: number[] = [];
  if (h.result) return out;
  for (let k = 0, i = h.turn; k < h.seats.length; k++, i = (i + 1) % h.seats.length) {
    const s = h.seats[i]!;
    if (s.status !== "active") continue;
    if (s.human) break;
    out.push(i);
  }
  return out;
}

export async function viewOf(user: UserRow, id: number): Promise<GameView> {
  return toView(await loadGame(user.id, id), user);
}

/* ---------- 战绩 ---------- */
export async function stats(userId: number) {
  const [[sum]] = await database().query<any[]>(
    "SELECT COUNT(*) AS n, COALESCE(SUM(user_won),0) AS w, COALESCE(SUM(user_delta),0) AS d, COALESCE(MAX(user_delta),0) AS top, COALESCE(MAX(user_type),0) AS best FROM zjh_hands WHERE user_id = ?", [userId]);
  const [rows] = await database().query<any[]>("SELECT user_delta, user_won, detail FROM zjh_hands WHERE user_id = ? ORDER BY id DESC LIMIT 200", [userId]);
  const rivals = new Map<string, { name: string; hands: number; beatMe: number; net: number }>();
  for (const r of rows) {
    const d = JSON.parse(r.detail) as { winners: number[]; seats: { key: string; name: string; delta: number }[] };
    d.seats.forEach((s, i) => {
      if (i === 0) return;
      const x = rivals.get(s.key) ?? { name: s.name, hands: 0, beatMe: 0, net: 0 };
      x.name = x.name || s.name; x.hands++; x.net += s.delta;
      if (d.winners.includes(i) && !r.user_won) x.beatMe++;
      rivals.set(s.key, x);
    });
  }
  let acc = 0;
  return {
    hands: Number(sum.n), wins: Number(sum.w), net: Number(sum.d), biggest: Number(sum.top), bestType: Number(sum.best),
    curve: rows.map((r) => Number(r.user_delta)).reverse().map((d) => (acc += d)),
    rivals: [...rivals.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.beatMe - a.beatMe),
  };
}
