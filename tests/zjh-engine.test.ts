import { describe, expect, it } from "vitest";
import { compareHands, describe as desc, equity, evaluate, makeCard as c, shuffle, winnersOf } from "@/lib/zjh/cards";
import { act, contenders, legalActions, startHand, type Hand, type Rules } from "@/lib/zjh/engine";
import { ruleAction } from "@/lib/zjh/bot";

const RULES: Rules = { ante: 10, multiples: [1, 2, 5, 10], maxRounds: 15, compareFromRound: 2 };
const H = {
  豹子2: [c(2, 0), c(2, 1), c(2, 2)], 豹子A: [c(14, 0), c(14, 1), c(14, 2)],
  同花顺: [c(4, 1), c(5, 1), c(6, 1)], 顺子QKA: [c(12, 0), c(13, 1), c(14, 2)], 顺子A23: [c(14, 0), c(2, 1), c(3, 2)], 顺子234: [c(2, 0), c(3, 1), c(4, 2)],
  同花A: [c(14, 3), c(9, 3), c(4, 3)], 对A: [c(14, 0), c(14, 1), c(2, 2)], 对9大: [c(9, 0), c(9, 1), c(13, 2)], 对9小: [c(9, 2), c(9, 3), c(4, 2)],
  单A: [c(14, 0), c(13, 1), c(11, 2)], 杂235: [c(2, 0), c(3, 1), c(5, 2)], 同花235: [c(2, 1), c(3, 1), c(5, 1)],
};
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

// 指定每个座位的手牌开局
function deal(hands: number[][], chips: number[] = hands.map(() => 1000), rules = RULES): Hand {
  const n = hands.length;
  const deck: number[] = [];
  hands.forEach((h, i) => h.forEach((card, k) => { deck[i + k * n] = card; }));
  return startHand(hands.map((_, i) => ({ key: `p${i}`, name: `p${i}`, human: i === 0, chips: chips[i]! })), rules, n - 1, deck, 1);
}
const total = (h: Hand) => h.seats.reduce((s, x) => s + x.chips, 0) + (h.result ? 0 : h.pot);

describe("牌型", () => {
  it("豹子 > 同花顺 > 顺子 > 同花 > 对子 > 单张", () => {
    const order = [H.豹子2, H.同花顺, H.顺子A23, H.同花A, H.对9小, H.单A].map(evaluate);
    for (let i = 1; i < order.length; i++) expect(compareHands(order[i - 1]!, order[i]!)).toBeGreaterThan(0);
  });
  it("QKA 是最大顺子，A23 是最小顺子", () => {
    expect(compareHands(evaluate(H.顺子QKA), evaluate(H.顺子234))).toBeGreaterThan(0);
    expect(compareHands(evaluate(H.顺子234), evaluate(H.顺子A23))).toBeGreaterThan(0);
  });
  it("对子先比对再比单张", () => {
    expect(compareHands(evaluate(H.对A), evaluate(H.对9大))).toBeGreaterThan(0);
    expect(compareHands(evaluate(H.对9大), evaluate(H.对9小))).toBeGreaterThan(0);
  });
  it("杂色 235 只赢豹子，同花 235 只算同花", () => {
    const x = evaluate(H.杂235);
    expect(compareHands(x, evaluate(H.豹子A))).toBeGreaterThan(0);
    expect(compareHands(evaluate(H.豹子A), x)).toBeLessThan(0);
    expect(compareHands(x, evaluate(H.对9小))).toBeLessThan(0);
    expect(evaluate(H.同花235).is235).toBe(false);
    expect(compareHands(evaluate(H.同花235), evaluate(H.豹子2))).toBeLessThan(0);
  });
  it("多人开牌时 235 吃掉豹子，剩下的照常比；没有豹子时 235 垫底", () => {
    expect(winnersOf([H.豹子A, H.杂235].map(evaluate))).toEqual([1]);
    expect(winnersOf([H.豹子A, H.杂235, H.对A].map(evaluate))).toEqual([2]);
    expect(winnersOf([H.单A, H.杂235, H.对A].map(evaluate))).toEqual([2]);
  });
  it("全部 22100 种组合的牌型数量正确", () => {
    const n = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) for (let k = j + 1; k < 52; k++) n[evaluate([i, j, k]).type]!++;
    expect(n).toEqual([16440, 3744, 1096, 720, 48, 52]);
  });
  it("描述和胜率", () => {
    expect([desc(H.对9大), desc(H.顺子QKA), desc(H.顺子A23), desc(H.豹子A), desc(H.同花A)]).toEqual(["对子9", "顺子QKA", "顺子A23", "豹子A", "同花A"]);
    expect(equity(H.豹子A)).toBeGreaterThan(0.99);
    expect(equity(H.杂235)).toBeLessThan(0.02);
  });
});

describe("下注", () => {
  it("闷牌付一倍，看牌后付两倍，看牌不结束回合", () => {
    let h = deal([H.对A, H.对9大, H.单A]);
    expect(legalActions(h, 0).callCost).toBe(10);
    h = act(h, 0, { type: "look" });
    expect(h.turn).toBe(0);
    expect(legalActions(h, 0).callCost).toBe(20);
    h = act(h, 0, { type: "raise", to: 50 });
    expect(h.seats[0]!.bet).toBe(110);
    expect(h.turn).toBe(1);
    expect(legalActions(h, 1)).toMatchObject({ callCost: 50, raises: [{ to: 100, cost: 100 }] });
  });
  it("第一轮不能比牌；闷牌在多人时不能比牌，剩两人时可以", () => {
    let h = deal([H.对A, H.对9大, H.单A]);
    h = act(act(act(h, 0, { type: "call" }), 1, { type: "call" }), 2, { type: "call" });
    expect(h.round).toBe(2);
    expect(legalActions(h, 0).compareTargets).toEqual([]);
    expect(legalActions(act(h, 0, { type: "look" }), 0).compareTargets).toEqual([1, 2]);
    h = act(h, 0, { type: "fold" });
    expect(legalActions(h, 1).compareTargets).toEqual([2]);
  });
  it("没轮到、已弃牌、非法加注都会拒绝，且不改动原状态", () => {
    const h = deal([H.对A, H.对9大, H.单A]);
    const before = JSON.stringify(h);
    expect(() => act(h, 1, { type: "call" })).toThrow();
    for (const to of [10, 5, 0, -20, 101, 20.5, NaN, undefined]) expect(() => act(h, 0, { type: "raise", to })).toThrow();
    expect(() => act(h, 0, { type: "compare", target: 1 })).toThrow();
    act(h, 0, { type: "fold" });
    expect(JSON.stringify(h)).toBe(before);
  });
});

describe("自填加注数额", () => {
  const wide: Rules = { ...RULES, multiples: [2, 5, 10, 20, 50], cap: 1000 };
  it("范围内任意整数都能加，看过牌的付两倍，后面的人按新单注跟", () => {
    let h = deal([H.对A, H.对9大, H.单A], undefined, wide);
    expect(legalActions(h, 0)).toMatchObject({ raiseMin: 11, raiseMax: 990 });
    h = act(h, 0, { type: "look" });
    expect(legalActions(h, 0)).toMatchObject({ raiseMin: 11, raiseMax: 495 });
    h = act(h, 0, { type: "raise", to: 137 });
    expect(h.seats[0]!.bet).toBe(10 + 274);
    expect(legalActions(h, 1)).toMatchObject({ callCost: 137, raiseMin: 138 });
  });
  it("不超过单注上限；筹码加不动时没有加注选项", () => {
    const rich = deal([H.对A, H.对9大], [9000, 9000], wide);
    expect(legalActions(rich, 0).raiseMax).toBe(1000);
    const h = act(rich, 0, { type: "raise", to: 1000 });
    expect(legalActions(h, 1)).toMatchObject({ raises: [], raiseMin: 0, raiseMax: 0 });
  });
  it("够不着快捷档但还能加时，给出最高能加的数", () => {
    const h = deal([H.对A, H.对9大], [25, 1000], wide);
    expect(legalActions(h, 0).raises).toEqual([{ to: 15, cost: 15 }]);
  });
  it("没有单注上限的老牌局按最大档位封顶", () => expect(legalActions(deal([H.对A, H.对9大]), 0).raiseMax).toBe(100));
});

describe("结束和分池", () => {
  it("其他人都弃牌时最后一人拿走底池", () => {
    let h = deal([H.杂235, H.对A]);
    h = act(h, 0, { type: "raise", to: 100 });
    h = act(h, 1, { type: "fold" });
    expect(h.result).toMatchObject({ reason: "last", winners: [0], delta: [10, -10] });
  });
  it("牌面相同时发起比牌的人输", () => {
    let h = deal([[c(9, 0), c(9, 1), c(4, 0)], [c(9, 2), c(9, 3), c(4, 1)]]);
    h = act(act(h, 0, { type: "call" }), 1, { type: "call" });
    h = act(h, 0, { type: "compare", target: 1 });
    expect(h.result).toMatchObject({ reason: "compare", winners: [1] });
  });
  it("短筹码全下只能赢自己够得着的部分", () => {
    // 0 号只有 30，牌最大；1、2 号继续下注
    let h = deal([H.豹子A, H.对A.map((x) => x + 0), H.单A.map((x) => (x === c(14, 0) ? c(14, 3) : x))].map((x, i) => (i === 1 ? [c(10, 0), c(10, 1), c(2, 2)] : x)), [30, 1000, 1000]);
    h = act(h, 0, { type: "call" }); // 剩 10
    h = act(h, 1, { type: "raise", to: 100 });
    h = act(h, 2, { type: "call" });
    expect(legalActions(h, 0)).toMatchObject({ canCall: false, canAllin: true });
    h = act(h, 0, { type: "allin" });
    expect(h.seats[0]!.status).toBe("allin");
    expect(legalActions(h, 1).compareTargets).toEqual([]); // 单注已看牌才能比，三人在局
    h = act(act(h, 1, { type: "look" }), 1, { type: "compare", target: 2 });
    expect(h.result!.reason).toBe("showdown");
    expect(h.seats[0]!.chips).toBe(90);
    expect(h.seats[1]!.chips).toBe(1000 - 310 + (450 - 90));
    expect(total(h)).toBe(2030);
  });
  it("到封顶轮数强制开牌", () => {
    let h = deal([H.对A, H.对9大, H.单A].map((x, i) => (i === 2 ? [c(12, 0), c(8, 1), c(3, 2)] : x)), [5000, 5000, 5000], { ...RULES, maxRounds: 3 });
    for (let k = 0; k < 9; k++) h = act(h, h.turn, { type: "call" });
    expect(h.result).toMatchObject({ reason: "showdown", winners: [0] });
  });
  it("闷牌付一半也算跟够，封顶开牌时最大的牌通吃", () => {
    let h = deal([H.对9大, [c(7, 0), c(7, 1), c(7, 2)], H.单A], [1000, 1000, 1000], { ...RULES, maxRounds: 3 });
    h = act(act(h, 0, { type: "look" }), 0, { type: "raise", to: 50 });
    h = act(h, 1, { type: "call" });
    h = act(act(h, 2, { type: "look" }), 2, { type: "call" });
    while (!h.result) h = act(h, h.turn, { type: "call" });
    expect(h.seats.map((s) => s.bet)).toEqual([310, 160, 310]);
    expect(h.result).toMatchObject({ reason: "showdown", winners: [1], payouts: [{ seat: 1, amount: 780 }] });
  });
  it("加注加到全下时，剩下那位要先表态", () => {
    const start = () => act(deal([H.对9大, H.对A], [110, 1000]), 0, { type: "raise", to: 100 });
    let h = start();
    expect(h.seats[0]!.status).toBe("allin");
    expect([h.result, h.turn]).toEqual([null, 1]);
    expect(act(h, 1, { type: "fold" }).result).toMatchObject({ reason: "last", winners: [0], delta: [10, -10] });
    h = act(h, 1, { type: "call" });
    expect(h.result).toMatchObject({ reason: "showdown", winners: [1], delta: [-110, 110] });
  });
  it("看牌后全下，只争自己折算后跟得上的部分", () => {
    // 0 号看牌全下 40（等于闷牌 20），另外两人闷跟到 60
    let h = deal([[c(7, 0), c(7, 1), c(7, 2)], H.对A, H.对9大], [50, 1000, 1000]);
    h = act(act(h, 0, { type: "look" }), 0, { type: "raise", to: 20 });
    expect(h.seats[0]!).toMatchObject({ status: "allin", bet: 50 });
    h = act(act(h, 1, { type: "raise", to: 50 }), 2, { type: "call" });
    h = act(h, 1, { type: "look" });
    h = act(h, 1, { type: "compare", target: 2 });
    // 主池：0 号 50 + 另外两人各 30；其余归对 A
    expect(h.result!.payouts).toEqual([{ seat: 0, amount: 110 }, { seat: 1, amount: 50 + 160 + 60 - 110 }]);
  });
  // 随机走法覆盖各种边角，救场逻辑单独跑少量局
  function simulate(games: number, pick: (h: Hand, r: () => number) => ReturnType<typeof ruleAction>) {
    const r = rng(20261228);
    const int = (m: number) => Math.floor(r() * m);
    for (let g = 0; g < games; g++) {
      const n = 2 + int(8);
      const start = Array.from({ length: n }, () => 10 + int(g % 3 ? 1500 : 120));
      const sum = start.reduce((a, b) => a + b, 0);
      let h = startHand(start.map((chips, i) => ({ key: `p${i}`, name: `p${i}`, human: false, chips })), g % 2 ? RULES : { ...RULES, multiples: [2, 5, 10, 20, 50], cap: 1000 }, int(n), shuffle(int), g);
      for (let steps = 0; !h.result; steps++) {
        if (steps > 600) throw new Error("牌局没有结束");
        h = act(h, h.turn, pick(h, r));
        if (h.seats.some((s) => s.chips < 0)) throw new Error("筹码为负");
        if (total(h) !== sum) throw new Error(`筹码不守恒：第 ${g} 局`);
      }
      if (!h.result.winners.length || h.result.delta.reduce((a, b) => a + b, 0) !== 0) throw new Error("结算错误");
      if (h.result.winners.some((w) => !contenders(h).includes(w))) throw new Error("赢家不在局中");
    }
  }
  it("随机走 10000 局：筹码守恒、不会卡死、赢家合法", () => {
    simulate(10000, (h, r) => {
      const l = legalActions(h, h.turn);
      const options: ReturnType<typeof ruleAction>[] = [{ type: "fold" }, ...(l.canLook ? [{ type: "look" as const }] : []),
        ...(l.canCall ? Array(3).fill({ type: "call" }) : Array(2).fill({ type: "allin" })),
        ...(l.raiseMax ? [{ type: "raise" as const, to: l.raiseMin + Math.floor(r() ** 3 * (l.raiseMax - l.raiseMin + 1)) }] : []), ...l.compareTargets.map((target) => ({ type: "compare" as const, target }))];
      return options[Math.floor(r() * options.length)]!;
    });
  }, 30_000);
  it("救场逻辑打 100 局都能正常收尾", () => simulate(100, (h, r) => ruleAction(h, h.turn, r)), 30_000);
});
