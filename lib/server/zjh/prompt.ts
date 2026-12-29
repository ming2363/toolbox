// 给模型的提示词。只包含这个座位该知道的信息：自己的牌（看过才有）和公开信息
import { cardName, describe, equity, evaluate, rankLabel, rankOf, type Card } from "@/lib/zjh/cards";
import { contenders, legalActions, type Hand, type LogEntry } from "@/lib/zjh/engine";
import type { Level } from "@/lib/zjh/config";
import type { Character, GameState } from "./types";

const pct = (x: number) => `${Math.round(x * 100)}%`;

const COMMON_TIPS = [
  "跟注划不划算：胜率高于“所需胜率”就值得跟，低很多就该弃。",
  "闷牌只付一半的钱，前两轮闷着能给看过牌的人施压；注码变大后再看牌。",
  "对手看过牌还连续加注，多半真有牌；对手常弃牌，就多加注偷底池。",
  "人越多越需要大牌；只剩两三人时，对子以上就能打。",
  "拿到大牌别急着吓跑所有人，也别一直只跟不加，要让底池长大。",
  "比牌能直接淘汰一个人，胜率明显占优又不想拖时就用，优先挑气势弱的。",
  "偶尔诈唬，但别对着从不弃牌的人诈唬。",
  "加注数额要有章法：试探加一点，牌好时付底池的三分之一到一整个，只有极大的牌或关键诈唬才往高了加。",
];

export function systemPrompt(c: Character, lv: Level): string {
  return [
    `你在一张炸金花牌桌上扮演「${c.name}」，目标是赢光别人的筹码。`,
    `【性格】${c.persona}`,
    ...(lv.tips ? [`【你的打法】${c.tips}`, `【通用技巧】${COMMON_TIPS.join("")}`] : ["【你的打法】凭感觉打，偶尔犯糊涂。"]),
    "【规则】每人三张牌。豹子>同花顺>顺子>同花>对子>单张；不同花色的2、3、5只赢豹子。没看牌叫闷牌，跟注付1倍单注；看过牌付2倍。加注会抬高所有人的单注。比牌输的人立刻出局，牌面相同时发起的人输。",
    "【说话】say 是当众说的一句话，20字以内，要有你的个性，接着场上刚发生的事说，别重复之前的话。可以撒谎、激将、装可怜，但绝不能说出你真实的牌型和点数。",
    "【输出】只输出一个 JSON 对象，不要其他文字：",
    '{"think":"内心盘算，60字以内","action":"可选动作里的英文单词","to":加注到的单注或null,"target":比牌座位号或null,"if_raised":"轮到你之前有人加注时改做什么：fold/call/raise","say":"台词"}',
  ].join("\n");
}

const VERB: Record<string, string> = { ante: "下底注", look: "看牌", fold: "弃牌", call: "跟注", raise: "加注", compare: "比牌", allin: "全下", showdown: "开牌" };
export function logLine(h: Hand, e: LogEntry): string {
  const who = `${e.seat}号${h.seats[e.seat]!.name}`;
  if (e.type === "raise") return `${who}${e.blind ? "闷" : ""}加注到${e.unit}`;
  if (e.type === "compare") return `${who}找${e.target}号比牌，${e.loser}号出局`;
  if (e.type === "call") return `${who}${e.blind ? "闷跟" : "跟注"}${e.cost}`;
  return `${who}${VERB[e.type] ?? e.type}`;
}

export function userPrompt(h: Hand, i: number, st: GameState, lv: Level, startChips: number): string {
  const me = h.seats[i]!;
  // 预先思考时可能还没轮到，按“轮到自己”来算合法动作
  const legal = legalActions({ ...h, turn: i }, i);
  const rivals = contenders(h).filter((x) => x !== i);
  const out: string[] = [
    `第${h.no}局 第${h.round}轮（第${h.rules.maxRounds}轮打完强制开牌）。底池${h.pot}，当前单注${h.unit}。`,
    `你是${i}号，剩余筹码${me.chips}（开局${startChips}），本局已投入${me.bet}。`,
  ];
  if (me.looked) {
    out.push(`你的牌：${me.cards.map(cardName).join(" ")}，是${describe(me.cards)}。`);
    if (lv.odds) {
      const single = equity(me.cards);
      const need = legal.callCost / (h.pot + legal.callCost);
      out.push(`单挑一手随机牌的胜率${pct(single)}，同时赢在场${rivals.length}人约${pct(single ** rivals.length)}；跟注要${legal.callCost}，所需胜率${pct(need)}。`);
    }
  } else {
    out.push(`你还没看牌，跟注只要${legal.callCost}；看牌后跟注变成${legal.callCost * 2}。`);
  }
  out.push("在场对手：" + rivals.map((x) => {
    const s = h.seats[x]!;
    return `${x}号${s.name}（${s.status === "allin" ? "已全下" : s.looked ? "看过牌" : "闷牌"}，筹码${s.chips}，已投入${s.bet}）`;
  }).join("；"));
  const log = h.log.slice(-24).map((e) => logLine(h, e) + (e.say ? `，说“${e.say}”` : ""));
  out.push(log.length ? `本局经过：${log.join("；")}` : "本局刚开始，还没人行动。");
  if (lv.habits) {
    const lines = h.seats.map((s, x) => {
      const hs = st.habits[s.key] ?? [];
      if (x === i || hs.length < 2) return "";
      const n = hs.length;
      return `${x}号${s.name}近${n}局：弃牌${pct(hs.filter((a) => a.folded).length / n)}，加注过${pct(hs.filter((a) => a.raises > 0).length / n)}，拿单张还加注${hs.filter((a) => a.bluff).length}次`;
    }).filter(Boolean);
    if (lines.length) out.push("各人习惯：" + lines.join("；"));
  }
  if (lv.lines && st.lines.length) out.push("0号最近亮牌的打法：" + st.lines.join("；"));

  const common = legal.raises.filter((r) => r.to < legal.raiseMax); // 顶格的数不算常用
  const acts = [
    ...(legal.canLook ? ["look（免费看牌，看完再决定）"] : []),
    ...(legal.canCall ? [`call（跟注，付${legal.callCost}）`] : []),
    ...(legal.raises.length ? [`raise（to 填 ${legal.raiseMin}～${legal.raiseMax} 的整数，付 to 的 ${me.looked ? 2 : 1} 倍${common.length ? `，常用 ${common.map((r) => `${r.to}付${r.cost}`).join("、")}` : ""}）`] : []),
    ...(legal.compareTargets.length ? [`compare（付${legal.callCost}，target 填 ${legal.compareTargets.join("/")}）`] : []),
    ...(legal.canAllin ? [`allin（全下${me.chips}）`] : []),
    "fold（弃牌）",
  ];
  out.push("可选动作：" + acts.join("；"));
  return out.join("\n");
}

// 台词里报出自己真实的牌型或点数时丢弃，避免把底牌说漏
export function cleanSay(raw: unknown, cards: readonly Card[], looked: boolean): string {
  let s = String(raw ?? "").replace(/[\r\n]+/g, " ").replace(/^["“「\s]+|["”」\s]+$/g, "").trim();
  if (s.length > 20) {
    // 太长就在最后一个标点处收住，收不住再截断
    const cut = s.slice(0, 20).match(/^.{7,}[，。！？!?~、；…]/)?.[0];
    s = cut ? cut.replace(/[，、；]$/, "") : [...s].slice(0, 19).join("") + "…";
  }
  if (!s || !looked) return s;
  const v = evaluate(cards);
  const aliases: Record<string, RegExp> = {
    单张: /单张|散牌|高牌|啥也没有|什么都没/, 对子: /对子|一对/, 同花: /同花|金花/, 顺子: /顺子|连牌/, 同花顺: /同花|顺子|顺金/, 豹子: /豹子|三条|炸弹/,
  };
  if (aliases[v.name]!.test(s)) return "";
  for (const r of new Set(cards.map(rankOf))) {
    const l = rankLabel(r);
    if (new RegExp(`(对|三条|三张|单|带|张|[两俩二三仨]个?)\\s*(老)?${l}(?!\\d)|(^|\\D)${l}${l}+(?!\\d)`, "i").test(s)) return "";
    if (r > 10 && new RegExp(`(^|[^a-z])${l}([^a-z]|$)`, "i").test(s)) return "";
  }
  return s;
}
