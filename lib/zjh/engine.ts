// 炸金花牌局流程：下注、比牌、全下、边池、开牌。纯函数式更新，输入状态不会被改动
import { compareHands, describe, evaluate, winnersOf, type Card } from "./cards";

export type SeatStatus = "active" | "allin" | "folded" | "lost";
export type Seat = {
  key: string; // 真人固定为 me，对手为角色 code
  name: string;
  human: boolean;
  chips: number;
  bet: number; // 本局已投入
  looked: boolean;
  status: SeatStatus;
  cards: Card[];
};
export type Rules = { ante: number; multiples: number[]; cap?: number; // cap：单注上限，老牌局没有这一项时取最大档位
  maxRounds: number; compareFromRound: number };
export type ActionType = "look" | "fold" | "call" | "raise" | "compare" | "allin";
export type Action = { type: ActionType; to?: number; target?: number };
export type LogEntry = {
  seq: number; round: number; seat: number; type: ActionType | "ante" | "showdown";
  cost: number; unit: number; blind: boolean; target?: number; loser?: number; say?: string; think?: string; model?: string; ms?: number; rescue?: boolean;
};
export type Payout = { seat: number; amount: number };
export type HandResult = { reason: "last" | "compare" | "showdown"; winners: number[]; payouts: Payout[]; delta: number[]; pot: number; desc: string[] };
export type Hand = {
  no: number; rules: Rules; seats: Seat[]; dealer: number; first: number; turn: number;
  round: number; unit: number; pot: number; seq: number; log: LogEntry[]; seen: [number, number][]; result: HandResult | null;
};

export class RuleError extends Error {}

const clone = (h: Hand): Hand => structuredClone(h);
const inPlay = (s: Seat) => s.status === "active" || s.status === "allin";
export const contenders = (h: Hand) => h.seats.map((_, i) => i).filter((i) => inPlay(h.seats[i]!));
export const actives = (h: Hand) => h.seats.map((_, i) => i).filter((i) => h.seats[i]!.status === "active");
const payFor = (s: Seat, unit: number) => (s.looked ? unit * 2 : unit);

export type Entrant = { key: string; name: string; human: boolean; chips: number };

export function startHand(entrants: Entrant[], rules: Rules, dealer: number, deck: Card[], no: number): Hand {
  const n = entrants.length;
  if (n < 2 || n > 9) throw new RuleError("人数必须是 2 到 9 人");
  if (entrants.some((e) => e.chips < rules.ante)) throw new RuleError("有人筹码不够底注");
  const seats: Seat[] = entrants.map((e, i) => {
    const chips = e.chips - rules.ante;
    return { ...e, chips, bet: rules.ante, looked: false, status: chips === 0 ? "allin" : "active", cards: [deck[i]!, deck[i + n]!, deck[i + 2 * n]!] };
  });
  const first = (dealer + 1) % n;
  const h: Hand = { no, rules, seats, dealer, first, turn: first, round: 1, unit: rules.ante, pot: rules.ante * n, seq: 0, log: [], seen: [], result: null };
  if (seats[first]!.status !== "active") advance(h, first);
  else settleIfDone(h);
  return h;
}

export type Legal = {
  canLook: boolean; callCost: number; canCall: boolean; canAllin: boolean;
  raises: { to: number; cost: number }[]; raiseMin: number; raiseMax: number; // 快捷档位，以及可以自填的范围（0 表示不能加）
  compareTargets: number[];
};

export function legalActions(h: Hand, i: number): Legal {
  const s = h.seats[i]!;
  const none: Legal = { canLook: false, callCost: 0, canCall: false, canAllin: false, raises: [], raiseMin: 0, raiseMax: 0, compareTargets: [] };
  if (h.result || h.turn !== i || s.status !== "active") return none;
  const callCost = payFor(s, h.unit);
  const canCall = s.chips >= callCost;
  const steps = h.rules.multiples.map((m) => Math.floor(m * h.rules.ante));
  const top = Math.min(Math.floor(h.rules.cap ?? Math.max(...steps)), Math.floor(s.chips / payFor(s, 1)));
  const canRaise = top > h.unit;
  const quick = steps.filter((to) => to > h.unit && to <= top);
  const raises = (quick.length || !canRaise ? quick : [top]).map((to) => ({ to, cost: payFor(s, to) }));
  const headsUp = contenders(h).length === 2;
  const compareOk = h.round >= h.rules.compareFromRound && canCall && (s.looked || headsUp);
  return {
    canLook: !s.looked, callCost, canCall, canAllin: !canCall, raises,
    raiseMin: canRaise ? h.unit + 1 : 0, raiseMax: canRaise ? top : 0,
    compareTargets: compareOk ? actives(h).filter((x) => x !== i) : [],
  };
}

export type Extra = Pick<LogEntry, "say" | "think" | "model" | "ms" | "rescue">;

export function act(prev: Hand, i: number, a: Action, extra: Extra = {}): Hand {
  if (prev.result) throw new RuleError("本局已结束");
  if (prev.turn !== i) throw new RuleError("还没轮到");
  const legal = legalActions(prev, i);
  const h = clone(prev);
  const s = h.seats[i]!;
  const log = (cost: number, more: Partial<LogEntry> = {}) => {
    h.log.push({ seq: ++h.seq, round: h.round, seat: i, type: a.type, cost, unit: h.unit, blind: !s.looked, ...more, ...extra });
  };
  const pay = (cost: number) => { s.chips -= cost; s.bet += cost; h.pot += cost; };

  switch (a.type) {
    case "look":
      if (!legal.canLook) throw new RuleError("已经看过牌");
      s.looked = true;
      log(0);
      return h; // 看牌不结束回合
    case "fold":
      s.status = "folded";
      log(0);
      break;
    case "call":
      if (!legal.canCall) throw new RuleError("筹码不够跟注");
      pay(legal.callCost);
      log(legal.callCost);
      break;
    case "raise": {
      const to = a.to;
      if (to === undefined || !Number.isInteger(to) || !legal.raiseMax || to < legal.raiseMin || to > legal.raiseMax) throw new RuleError("不能加到这个数");
      const cost = payFor(s, to);
      h.unit = to;
      pay(cost);
      log(cost);
      break;
    }
    case "allin": {
      if (!legal.canAllin) throw new RuleError("筹码够跟注时不能全下");
      const cost = s.chips;
      pay(cost);
      log(cost);
      break;
    }
    case "compare": {
      const t = a.target;
      if (t === undefined || !legal.compareTargets.includes(t)) throw new RuleError("不能和这个人比牌");
      pay(legal.callCost);
      // 牌面相同时发起方输
      const loser = compareHands(evaluate(s.cards), evaluate(h.seats[t]!.cards)) > 0 ? t : i;
      h.seats[loser]!.status = "lost";
      h.seen.push([i, t], [t, i]);
      log(legal.callCost, { target: t, loser });
      break;
    }
  }
  if (s.status === "active" && s.chips === 0) s.status = "allin";
  advance(h, i);
  return h;
}

// 闷牌付 1 等于看牌付 2。先把投入折成同一把尺子（闷牌算两份、看牌算一份）再比谁跟得够
const blindBet = (h: Hand, i: number) => h.log.reduce((sum, e) => sum + (e.seat === i && e.blind ? e.cost : 0), h.rules.ante);
const weight = (h: Hand, i: number) => h.seats[i]!.bet + blindBet(h, i);
// 某人投入里前 w 份对应的实际筹码
const chipsWithin = (h: Hand, i: number, w: number) => { const b = blindBet(h, i); return Math.min(h.seats[i]!.bet, w <= b * 2 ? Math.floor(w / 2) : w - b); };

// 本局是否该结束；没结束返回 false
function settleIfDone(h: Hand): boolean {
  const left = contenders(h);
  if (left.length === 1) { settle(h, h.log.at(-1)?.type === "compare" ? "compare" : "last"); return true; }
  const [last, ...rest] = actives(h);
  if (rest.length) return false;
  // 只剩一人还有筹码：别人全下的数他还没跟够，就得先让他表态
  if (last !== undefined && left.some((i) => weight(h, i) > weight(h, last))) return false;
  settle(h, "showdown");
  return true;
}

function advance(h: Hand, from: number) {
  if (settleIfDone(h)) return;
  const n = h.seats.length;
  let i = from;
  do {
    i = (i + 1) % n;
    if (i === h.first) h.round++;
    if (h.round > h.rules.maxRounds) { h.round = h.rules.maxRounds; settle(h, "showdown"); return; }
  } while (h.seats[i]!.status !== "active");
  h.turn = i;
}

function settle(h: Hand, reason: HandResult["reason"]) {
  const n = h.seats.length;
  const left = contenders(h);
  const win = new Array<number>(n).fill(0);
  if (left.length === 1) win[left[0]!] = h.pot;
  else {
    // 边池：按仍在局者折算后的投入分层，每层只由投入够的人争夺
    const levels = [...new Set(left.map((i) => weight(h, i)))].sort((a, b) => a - b);
    let prev = 0;
    levels.forEach((lv, k) => {
      const top = k === levels.length - 1;
      const layer = h.seats.reduce((sum, s, i) => sum + (top ? s.bet : chipsWithin(h, i, lv)) - (k ? chipsWithin(h, i, prev) : 0), 0);
      const able = left.filter((i) => weight(h, i) >= lv);
      const best = winnersOf(able.map((i) => evaluate(h.seats[i]!.cards))).map((x) => able[x]!);
      // 除不尽的零头从庄家下家开始依次给
      best.sort((a, b) => ((a - h.first + n) % n) - ((b - h.first + n) % n));
      const share = Math.floor(layer / best.length);
      best.forEach((i, x) => { win[i]! += share + (x < layer % best.length ? 1 : 0); });
      prev = lv;
    });
    h.log.push({ seq: ++h.seq, round: h.round, seat: left[0]!, type: "showdown", cost: 0, unit: h.unit, blind: false });
  }
  const payouts = win.map((amount, seat) => ({ seat, amount })).filter((p) => p.amount > 0);
  payouts.forEach((p) => { h.seats[p.seat]!.chips += p.amount; });
  h.result = {
    reason, payouts, pot: h.pot,
    winners: payouts.map((p) => p.seat).filter((i) => win[i]! > h.seats[i]!.bet || payouts.length === 1),
    delta: h.seats.map((s, i) => win[i]! - s.bet),
    desc: h.seats.map((s) => describe(s.cards)),
  };
  // 全员平分时没有净赢家，按分到筹码最多的算
  if (!h.result.winners.length) {
    const max = Math.max(...win);
    h.result.winners = payouts.filter((p) => p.amount === max).map((p) => p.seat);
  }
}
