// 炸金花牌型：纯函数，不依赖数据库和模型
// 一张牌用 0..51 表示：点数 = (c >> 2) + 2（2..14，14 为 A），花色 = c & 3（黑桃、红桃、梅花、方块）
export type Card = number;

export const SUITS = ["♠", "♥", "♣", "♦"] as const;
export const SUIT_NAMES = ["黑桃", "红桃", "梅花", "方块"] as const;
const RANK_LABEL: Record<number, string> = { 11: "J", 12: "Q", 13: "K", 14: "A" };

export const rankOf = (c: Card) => (c >> 2) + 2;
export const suitOf = (c: Card) => c & 3;
export const rankLabel = (r: number) => RANK_LABEL[r] ?? String(r);
export const cardName = (c: Card) => `${SUIT_NAMES[suitOf(c)]}${rankLabel(rankOf(c))}`;
// 测试和调试用："S14" 之类太难读，直接用 点数 + 花色下标
export const makeCard = (rank: number, suit: number): Card => (rank - 2) * 4 + suit;

// 牌型从小到大：单张 < 对子 < 同花 < 顺子 < 同花顺 < 豹子
export const HAND_TYPES = ["单张", "对子", "同花", "顺子", "同花顺", "豹子"] as const;
export type HandValue = { type: number; name: string; score: number; is235: boolean };

export function evaluate(cards: readonly Card[]): HandValue {
  const r = cards.map(rankOf).sort((a, b) => b - a) as [number, number, number];
  const flush = suitOf(cards[0]!) === suitOf(cards[1]!) && suitOf(cards[1]!) === suitOf(cards[2]!);
  const wheel = r[0] === 14 && r[1] === 3 && r[2] === 2; // A-2-3 是最小的顺子
  const straight = wheel || (r[0] - r[1] === 1 && r[1] - r[2] === 1);
  let type = 0;
  let key: [number, number, number] = r;
  if (r[0] === r[2]) type = 5;
  else if (straight) { type = flush ? 4 : 3; if (wheel) key = [3, 2, 1]; }
  else if (flush) type = 2;
  else if (r[0] === r[1] || r[1] === r[2]) {
    type = 1;
    key = [r[1], r[1], r[0] === r[1] ? r[2] : r[0]];
  }
  const score = type * 4096 + key[0] * 256 + key[1] * 16 + key[2];
  return { type, name: HAND_TYPES[type]!, score, is235: type === 0 && r[0] === 5 && r[1] === 3 && r[2] === 2 };
}

// 两手牌比大小：大于 0 表示 a 赢，0 表示牌面相同。不同花色的 2-3-5 只赢豹子
export function compareHands(a: HandValue, b: HandValue): number {
  if (a.is235 && b.type === 5) return 1;
  if (b.is235 && a.type === 5) return -1;
  return a.score - b.score;
}

// 多人开牌：返回赢家下标（可能并列）。有 2-3-5 在场时豹子先被吃掉，剩下的按牌型比，2-3-5 只算单张
export function winnersOf(hands: HandValue[]): number[] {
  const eaten = hands.some((h) => h.is235);
  const left = hands.map((_, i) => i).filter((i) => !(eaten && hands[i]!.type === 5));
  const best = Math.max(...left.map((i) => hands[i]!.score));
  return left.filter((i) => hands[i]!.score === best);
}

// 具体描述，例如“对子9”“同花K”“顺子QKA”
export function describe(cards: readonly Card[]): string {
  const v = evaluate(cards);
  const r = cards.map(rankOf).sort((a, b) => b - a);
  if (v.type === 5) return `豹子${rankLabel(r[0]!)}`;
  if (v.type === 1) return `对子${rankLabel(r[1]!)}`;
  if (v.type === 3 || v.type === 4) return `${v.name}${(r[0] === 14 && r[1] === 3 ? [14, 2, 3] : [...r].reverse()).map(rankLabel).join("")}`;
  return `${v.name}${rankLabel(r[0]!)}`;
}

// 单挑一个随机对手的胜率：枚举剩余 49 张牌的全部组合，平局算半场
const equityCache = new Map<string, number>();
export function equity(cards: readonly Card[]): number {
  const id = [...cards].sort((a, b) => a - b).join();
  const hit = equityCache.get(id);
  if (hit !== undefined) return hit;
  const mine = evaluate(cards);
  const rest: Card[] = [];
  for (let c = 0; c < 52; c++) if (!cards.includes(c)) rest.push(c);
  let win = 0, total = 0;
  for (let i = 0; i < rest.length; i++)
    for (let j = i + 1; j < rest.length; j++)
      for (let k = j + 1; k < rest.length; k++) {
        const d = compareHands(mine, evaluate([rest[i]!, rest[j]!, rest[k]!]));
        win += d > 0 ? 1 : d === 0 ? 0.5 : 0;
        total++;
      }
  equityCache.set(id, win / total); // 最多 22100 种，常驻内存很小
  return win / total;
}

// 洗牌：随机源由调用方传入（服务端用加密随机数，测试用固定种子）
export function shuffle(randInt: (maxExclusive: number) => number): Card[] {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = randInt(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}
