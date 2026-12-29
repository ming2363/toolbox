// 对手的大脑：同一轮里所有即将行动的对手同时开始思考，轮到谁就取谁的结论
import { gatewayChat } from "../ai/gateway";
import { getUserModels } from "../ai/repo";
import type { UserRow } from "../users";
import { act, legalActions, type Action, type Extra, type Hand } from "@/lib/zjh/engine";
import { ruleAction } from "@/lib/zjh/bot";
import { thinkingParams, type Level, type ThinkMode, type ZjhConfig } from "@/lib/zjh/config";
import { cleanSay, systemPrompt, userPrompt } from "./prompt";
import type { Character, Game } from "./types";

type Choice = { action: Action["type"]; to?: number; target?: number; ifRaised: "fold" | "call" | "raise"; say: string; think: string };
export type Decision = { look: boolean; lookThink: string; choice: Choice | null; unit: number; model: string; ms: number };
type Plan = { promise: Promise<Decision>; at: number };
const PLAN_TTL = 10 * 60_000; // 中途离开的牌局，结论留十分钟就清掉

// 放在 globalThis 上：Next.js 各路由分别打包时仍共用一份。进程重启后按需重新思考，不影响牌局
const store: Map<string, Plan> = ((globalThis as any).__zjhPlans ??= new Map());
const keyOf = (gameId: number, h: Hand, round: number, seat: number) => `${gameId}:${h.no}:${round}:${seat}`;

export function dropPlans(gameId: number) {
  for (const k of store.keys()) if (k.startsWith(`${gameId}:`)) store.delete(k);
}

// 从当前行动者往后数，直到轮到真人为止，这些对手可以一起想
export function upcoming(h: Hand): { seat: number; round: number }[] {
  const list: { seat: number; round: number }[] = [];
  if (h.result) return list;
  const n = h.seats.length;
  // 真人已经出局时随时可能点“直接看结果”，只提前想三位，免得白问
  const max = h.seats.some((s) => s.human && s.status === "active") ? n : 3;
  let round = h.round;
  for (let k = 0, i = h.turn; k < n && list.length < max; k++) {
    const s = h.seats[i]!;
    if (s.status === "active") {
      if (s.human) break;
      if (round <= h.rules.maxRounds) list.push({ seat: i, round });
    }
    i = (i + 1) % n;
    if (i === h.first) round++;
  }
  return list;
}

export function ensurePlans(g: Game, chars: Map<string, Character>, cfg: ZjhConfig, user: UserRow) {
  const h = g.state.hand;
  for (const [k, p] of store) if (Date.now() - p.at > PLAN_TTL) store.delete(k);
  for (const { seat, round } of upcoming(h)) {
    const key = keyOf(g.id, h, round, seat);
    if (store.has(key)) continue;
    const plan: Plan = { at: Date.now(), promise: decide({ ...g, state: { ...g.state, hand: { ...h, round } } }, seat, chars, cfg, user) };
    plan.promise.catch(() => {}); // 可能没人来取，别变成未处理异常
    store.set(key, plan);
  }
}

export function planOf(g: Game): Plan | undefined {
  const h = g.state.hand;
  return store.get(keyOf(g.id, h, h.round, h.turn));
}
export function forgetPlan(g: Game) {
  const h = g.state.hand;
  store.delete(keyOf(g.id, h, h.round, h.turn));
}

// 有的模型会把动作写成中文
const WORDS: [RegExp, Action["type"]][] = [[/look|看牌/, "look"], [/fold|弃/, "fold"], [/raise|加注/, "raise"], [/compare|比牌/, "compare"], [/all.?in|全下/, "allin"], [/call|跟/, "call"]];
const readAction = (v: unknown) => WORDS.find(([re]) => re.test(String(v ?? "").toLowerCase()))?.[1];

// 取第一个完整的 JSON 对象，模型在后面多写的话不影响
function firstJson(text: string): Record<string, unknown> {
  const from = text.indexOf("{");
  for (let to = text.indexOf("}", from); from >= 0 && to >= 0; to = text.indexOf("}", to + 1)) {
    try { return JSON.parse(text.slice(from, to + 1)); } catch { /* 还没到结尾，继续往后找 */ }
  }
  throw new Error("没有返回 JSON");
}

function parseChoice(text: string, h: Hand, i: number): Choice {
  const o = firstJson(text.replace(/<think>[\s\S]*?<\/think>/gi, ""));
  const action = readAction(o.action);
  if (!action) throw new Error("动作无法识别");
  const num = (v: unknown) => { const x = String(v ?? "").match(/\d+/)?.[0]; return x === undefined ? undefined : Number(x); };
  let target = num(o.target);
  if (target === undefined && typeof o.target === "string") {
    const at = h.seats.findIndex((s) => (o.target as string).includes(s.name));
    if (at >= 0) target = at;
  }
  const raised = readAction(o.if_raised);
  const s = h.seats[i]!;
  return { action, to: num(o.to), target, ifRaised: raised === "fold" || raised === "raise" ? raised : "call", say: cleanSay(o.say, s.cards, s.looked), think: String(o.think ?? o.analysis ?? "").trim().slice(0, 200) };
}

// 普通用户只能用白名单里的模型：角色的模型不在名单里时，按座位换成名单里的
async function pickModels(c: Character, chars: Map<string, Character>, user: UserRow, seat: number): Promise<string[]> {
  const cheap = [...new Set([c.model, ...[...chars.values()].map((x) => x.model)])];
  if (user.role === "admin") return cheap;
  const allowed = await getUserModels();
  if (!allowed) return cheap;
  const ok = cheap.filter((m) => allowed.includes(m));
  if (ok[0] === c.model) return ok;
  const pool = ok.length ? ok : allowed;
  if (!pool.length) return [];
  return [...pool.slice(seat % pool.length), ...pool.slice(0, seat % pool.length)];
}

async function decide(g: Game, i: number, chars: Map<string, Character>, cfg: ZjhConfig, user: UserRow): Promise<Decision> {
  const started = Date.now();
  const h = g.state.hand;
  const seat = h.seats[i]!;
  const c = chars.get(seat.key);
  const lvKey = g.config.players.find((p) => p.code === seat.key)?.level ?? g.config.level;
  const lv: Level = cfg.levels[lvKey];
  const none = (model = ""): Decision => ({ look: false, lookThink: "", choice: null, unit: h.unit, model, ms: Date.now() - started });
  if (!c) return none();
  const models = await pickModels(c, chars, user, i);

  if (!models.length) return none();

  const once = async (hand: Hand, model: string, mode: ThinkMode, ms: number): Promise<{ choice: Choice; model: string } | null> => {
    const messages = [{ role: "system", content: systemPrompt(c, lv) }, { role: "user", content: userPrompt(hand, i, g.state, lv, g.config.chips) }];
    try {
      const call = gatewayChat(
        { user, appCode: "zjh", purpose: "text" },
        { messages, max_tokens: mode === "off" ? 400 : mode === "limited" ? 3000 : 12000, temperature: 0.9, extra: thinkingParams(cfg, model, mode) },
        model, { timeoutMs: ms, onlyModels: [model], noSearch: true },
      );
      const out = await withDeadline(call, ms + 1500);
      return { choice: parseChoice(String(out.json.choices?.[0]?.message?.content ?? ""), hand, i), model };
    } catch (e) {
      console.warn("炸金花对手思考失败，换下一种方式", seat.name, model, mode, (e as Error).message);
      return null;
    }
  };
  const ask = async (hand: Hand) => {
    const main = models[0]!, quick = cfg.quickTimeoutMs;
    // 没看牌时没什么可深想的，直接快答
    if (lv.think === "off" || !hand.seats[i]!.looked) {
      return (await once(hand, main, "off", quick)) ?? once(hand, models[1] ?? main, "off", quick);
    }
    // 深想的同时，到点前备一份快答：想不完就直接用，不用从头再等
    let done = false;
    const deep = once(hand, main, lv.think, lv.timeoutMs).then((r) => { if (r) done = true; return r; });
    const spare = Promise.race([deep.then((r) => !r), new Promise<boolean>((r) => setTimeout(() => r(true), Math.max(0, lv.timeoutMs - quick)))])
      .then((need) => (need && !done ? once(hand, main, "off", quick) : null));
    return (await deep) ?? (await spare) ?? (models[1] ? once(hand, models[1], "off", quick) : null);
  };

  const first = await ask(h);
  if (!first) return none();
  // 看牌不花钱，没看牌就想弃的先看一眼再决定
  if (first.choice.action === "fold" && !seat.looked) first.choice.action = "look";
  if (first.choice.action !== "look" || seat.looked) {
    const choice = first.choice.action === "look" ? { ...first.choice, action: "call" as const } : first.choice;
    return { look: false, lookThink: "", choice, unit: h.unit, model: first.model, ms: Date.now() - started };
  }
  // 决定看牌：带着牌面再想一次
  const looked: Hand = { ...h, seats: h.seats.map((s, x) => (x === i ? { ...s, looked: true } : s)) };
  const second = await ask(looked);
  const choice = second && second.choice.action === "look" ? { ...second.choice, action: "call" as const } : second?.choice ?? null;
  return { look: true, lookThink: first.choice.think, choice, unit: h.unit, model: second?.model ?? first.model, ms: Date.now() - started };
}

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([p, new Promise<T>((_, rej) => { timer = setTimeout(() => rej(new Error("超时")), ms); })]).finally(() => clearTimeout(timer));
}

// 把思考结论落到当前局面：期间有人加注就用备选动作；动作已不合法时换成最接近的
export function applyDecision(h0: Hand, d: Decision | null): Hand {
  const i = h0.turn;
  let h = h0;
  const base: Extra = d?.model ? { model: d.model, ms: d.ms } : {};
  if (d?.look && !h.seats[i]!.looked) h = act(h, i, { type: "look" }, { ...base, think: d.lookThink });
  if (!d?.choice) {
    for (let k = 0; k < 2; k++) {
      const a = ruleAction(h, i);
      h = act(h, i, a, { rescue: true });
      if (a.type !== "look") return h;
    }
    return h;
  }
  const c = d.choice;
  const legal = legalActions(h, i);
  const extra: Extra = { ...base, think: c.think, say: c.say || undefined };
  const raised = h.unit > d.unit;
  let type: Action["type"] = raised && c.action !== "fold" && !(c.action === "compare" && c.ifRaised !== "fold") ? c.ifRaised : c.action;
  if (type === "fold") return act(h, i, { type }, extra);
  if (legal.canAllin) return act(h, i, { type: "allin" }, extra); // 想继续但筹码不够跟，只能全下
  if (type === "allin") type = "raise";
  if (type === "compare") {
    if (c.target !== undefined && legal.compareTargets.includes(c.target)) return act(h, i, { type, target: c.target }, extra);
    if (legal.compareTargets.length) {
      // 想比的人已经出局，改挑投入最少的
      const target = [...legal.compareTargets].sort((a, b) => h.seats[a]!.bet - h.seats[b]!.bet)[0]!;
      return act(h, i, { type, target }, extra);
    }
    type = "call";
  }
  if (type === "raise" && legal.raises.length) {
    // 数额在范围内就照它说的加；没给数，或已经被别人抬过去了，就加到下一档，但最多翻倍，免得没想梭哈却顶到最高
    const to = c.to === undefined || c.to < legal.raiseMin ? Math.min(legal.raises[0]!.to, h.unit * 2) : Math.min(c.to, legal.raiseMax);
    return act(h, i, { type, to }, extra);
  }
  return act(h, i, { type: "call" }, extra);
}
