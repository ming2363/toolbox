// 救场逻辑：模型全部失败，或玩家弃牌后点“快进”时，由程序按胜率走一步
import { equity } from "./cards";
import { contenders, legalActions, type Action, type Hand } from "./engine";

export function winRate(h: Hand, i: number): number {
  return equity(h.seats[i]!.cards) ** (contenders(h).length - 1);
}

export function ruleAction(h: Hand, i: number, rand: () => number = Math.random): Action {
  const s = h.seats[i]!;
  const legal = legalActions(h, i);
  if (!s.looked) return h.round >= 3 || h.unit >= h.rules.ante * 5 || !legal.canCall ? { type: "look" } : { type: "call" };
  const single = equity(s.cards);
  const p = single ** (contenders(h).length - 1);
  if (legal.canAllin) return p > s.chips / (h.pot + s.chips) ? { type: "allin" } : { type: "fold" };
  const need = legal.callCost / (h.pot + legal.callCost);
  if (p < need && single < 0.7) return { type: "fold" };
  if (legal.compareTargets.length && h.round >= 4 && single > 0.55 && rand() < 0.5) {
    return { type: "compare", target: legal.compareTargets[Math.floor(rand() * legal.compareTargets.length)] };
  }
  if (single > 0.9 && legal.raises.length && rand() < 0.5) return { type: "raise", to: legal.raises[0]!.to };
  return { type: "call" };
}
