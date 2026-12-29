import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { database } from "@/lib/server/db";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { createProvider, createRoute, setUserModels } from "@/lib/server/ai/repo";
import { makeCard as c } from "@/lib/zjh/cards";
import { applyDecision, upcoming } from "@/lib/server/zjh/brain";
import { cleanSay } from "@/lib/server/zjh/prompt";
import { act as engineAct, startHand, type Hand } from "@/lib/zjh/engine";
import { toView } from "@/lib/server/zjh/service";
import { DEFAULT_CONFIG, mergeConfig, thinkingParams } from "@/lib/zjh/config";
import type { GameView } from "@/lib/zjh/view";
import { GET as setup } from "@/app/api/zjh/setup/route";
import { POST as create } from "@/app/api/zjh/games/route";
import { GET as get, DELETE as end } from "@/app/api/zjh/games/[id]/route";
import { POST as action } from "@/app/api/zjh/games/[id]/action/route";
import { POST as step } from "@/app/api/zjh/games/[id]/step/route";
import { POST as next } from "@/app/api/zjh/games/[id]/next/route";
import { POST as saveChar } from "@/app/api/zjh/characters/route";

const MODELS = ["doubao-seed-2-1-lite-260915", "deepseek-flash", "qwen4-35b-a3b", "qwen3.7-flash", "deepseek-v4.1-flash-1017", "qwen3.8-flash", "qwen3.5-flash", "qwen-flash"];
let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let reply: (body: any) => { status?: number; json?: unknown; delayMs?: number };
const say = (o: object, delayMs = 0) => ({ delayMs, json: { choices: [{ message: { content: JSON.stringify(o) } }], usage: { prompt_tokens: 100, completion_tokens: 20 } } });
const CALL = { think: "先跟一手", action: "call", to: null, target: null, if_raised: "call", say: "跟了" };

const req = (token: string, body?: unknown, method = "POST") => new Request("http://x", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
async function login(name: string, role: "admin" | "user" = "admin") {
  const u = await createUser({ username: name, password: "secret123", nickname: name });
  await database().query("UPDATE users SET role = ? WHERE id = ?", [role, u.id]);
  return { u, token: (await createSession(u.id, {})).token };
}
const conf = (codes: string[], more = {}) => ({ level: "normal", chips: 1000, ante: 10, maxRounds: 10, playerName: "老板", players: codes.map((code) => ({ code })), ...more });
async function open(token: string, codes: string[], more = {}): Promise<GameView> {
  const r = await create(req(token, conf(codes, more)));
  expect(r.status).toBe(200);
  return r.json();
}
// 庄家是随机的：真人先跟一手，保证每个对手都行动过
async function once(token: string, codes: string[]): Promise<GameView> {
  let v = await run(token, await open(token, codes));
  v = await (await action(req(token, { seq: v.hand.seq, type: "call" }), ctx(v.id))).json();
  return run(token, v);
}
// 自动推进到轮到真人或本局结束
async function run(token: string, v: GameView, fast = false): Promise<GameView> {
  for (let k = 0; k < 200 && !v.hand.result && v.hand.turn !== 0; k++) v = await (await step(req(token, { fast }), ctx(v.id))).json();
  return v;
}

beforeEach(async () => {
  await resetDb();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  reply = () => say(CALL);
  fake = await startFakeUpstream({ "/chat/completions": (b) => reply(b) });
  const p = await createProvider({ name: "P", baseUrl: fake.url, apiKey: "sk", models: MODELS });
  for (const model of [...MODELS, "qwen4-max"]) await createRoute({ purpose: "text", providerId: p.id, model, inputPrice: 1, outputPrice: 2 });
});
afterEach(async () => { vi.restoreAllMocks(); await fake.close(); });

describe("炸金花接口", () => {
  it("八个对手默认就位，名字和模型各不相同", async () => {
    const { token } = await login("a");
    const s = await (await setup(req(token, undefined, "GET"))).json();
    expect(s.characters.map((x: any) => x.name)).toEqual(["大肉嗬", "地主", "小白子", "emo哥", "涛妹", "禾木", "海英", "小黑"]);
    expect(new Set(s.characters.map((x: any) => x.model)).size).toBe(8);
    expect(s.levels).toHaveLength(4);
  });

  it("牌局进行中不向页面泄露任何底牌、想法和模型", async () => {
    const { token } = await login("a");
    let v = await run(token, await open(token, ["darouhe", "dizhu", "emoge"]));
    for (let k = 0; k < 3 && !v.hand.result; k++) {
      expect(v.seats.every((s) => s.cards === null && s.type === null)).toBe(true);
      const raw = JSON.stringify(v);
      for (const word of ["think", "model", "先跟一手", "seen", "deck"]) expect(raw).not.toContain(`"${word}"`);
      expect(raw).not.toContain("先跟一手");
      v = await (await action(req(token, { seq: v.hand.seq, type: "call" }), ctx(v.id))).json();
      v = await run(token, v);
    }
    v = await (await action(req(token, { seq: v.hand.seq, type: "look" }), ctx(v.id))).json();
    expect(v.seats[0]!.cards).toHaveLength(3);
    expect(v.seats.slice(1).every((s) => s.cards === null)).toBe(true);
  });

  it("提示词里只有自己的牌；没看牌时不出现任何牌面", async () => {
    const { token } = await login("a");
    const v = await once(token, ["darouhe", "dizhu"]);
    const text = fake.calls.map((x) => x.body.messages[1].content).join("\n");
    expect(text).toContain("你还没看牌");
    expect(text).not.toMatch(/(黑桃|红桃|梅花|方块)(\d|[JQKA])/);
    expect(fake.calls.every((x) => x.body.tools === undefined && x.body.max_tokens > 0)).toBe(true);
    const [[g]] = await database().query<any[]>("SELECT state FROM zjh_games WHERE id = ?", [v.id]);
    expect(JSON.parse(g.state).hand.seats[1].cards).toHaveLength(3);
  });

  it("同一轮的对手同时思考：八个对手每人 300ms，总耗时远小于逐个相加", async () => {
    const { token } = await login("a");
    reply = () => say(CALL, 300);
    let v = await run(token, await open(token, ["darouhe", "dizhu", "xiaobaizi", "emoge", "taomei", "hemu", "haiying", "xiaohei"]));
    v = await (await action(req(token, { seq: v.hand.seq, type: "call" }), ctx(v.id))).json();
    expect(v.hand.thinking).toHaveLength(8);
    const t0 = Date.now();
    v = await run(token, v);
    expect(Date.now() - t0).toBeLessThan(1200);
    expect(v.hand.turn).toBe(0);
  });

  it("看牌后带着自己的牌面再决定一次", async () => {
    const { token } = await login("a");
    reply = (b) => (b.messages[1].content.includes("look（免费看牌") ? say({ ...CALL, action: "look" }) : say(CALL));
    const v = await once(token, ["dizhu"]);
    expect(v.seats[1]!.looked).toBe(true);
    expect(v.hand.log.filter((e) => e.seat === 1).slice(0, 2).map((e) => e.type)).toEqual(["look", "call"]);
    expect(fake.calls.some((x) => /你的牌：(黑桃|红桃|梅花|方块)/.test(x.body.messages[1].content))).toBe(true);
  });

  it("动作写成中文也认得；没看牌就想弃的先看一眼", async () => {
    const { token } = await login("a");
    reply = (b) => (b.messages[1].content.includes("look（免费看牌") ? say({ ...CALL, action: "弃牌" }) : say({ ...CALL, action: "跟注" }));
    const v = await once(token, ["emoge"]);
    expect(v.hand.log.filter((e) => e.seat === 1).slice(0, 2).map((e) => e.type)).toEqual(["look", "call"]);
  });

  it("模型超时、乱码、报错时牌局照常推进，且只在便宜模型里换", async () => {
    const { token } = await login("a");
    let k = 0;
    reply = () => (k++ % 2 ? { status: 500, json: {} } : { json: { choices: [{ message: { content: "我不想玩了" } }] } });
    let v = await open(token, ["darouhe", "dizhu", "emoge"]);
    for (let r = 0; r < 30 && !v.hand.result; r++) {
      v = await run(token, v);
      if (!v.hand.result) v = await (await action(req(token, { seq: v.hand.seq, type: v.legal!.canCall ? "call" : "allin" }), ctx(v.id))).json();
    }
    expect(v.hand.result).toBeTruthy();
    expect(v.hand.log.some((e) => e.rescue)).toBe(true);
    expect(fake.calls.some((x) => x.body.model === "qwen4-max")).toBe(false);
  });

  it("闷着赢了比牌不会提前看到牌，输了才亮", () => {
    const people = ["me", "a", "b"].map((key) => ({ key, name: key, human: key === "me", chips: 1000 }));
    const deal = (mine: number[], a: number[]) => {
      const b = [30, 21, 12];
      let h = startHand(people, { ante: 10, multiples: [1, 2, 5, 10], maxRounds: 10, compareFromRound: 2 }, 2, [0, 1, 2].flatMap((k) => [mine[k]!, a[k]!, b[k]!]), 1);
      for (let k = 0; k < 4; k++) h = engineAct(h, h.turn, { type: "call" });
      return engineAct(engineAct(h, 1, { type: "look" }), 1, { type: "compare", target: 0 });
    };
    const view = (hand: Hand) => toView({ id: 1, userId: 1, version: 1, status: "playing", config: { level: "normal", chips: 1000, players: [] }, state: { hand, rebuys: {}, topups: [] } } as any, { role: "user" } as any);
    const big = [c(14, 0), c(14, 1), c(14, 2)], small = [c(9, 0), c(7, 1), c(4, 2)];
    const won = view(deal(big, small));
    expect(won.seats[1]!.status).toBe("lost");
    expect(won.seats.map((s) => s.cards)).toEqual([null, null, null]);
    const lost = view(deal(small, big));
    expect(lost.seats.map((s) => !!s.cards)).toEqual([true, true, false]);
  });

  it("模型在 JSON 前后多写了话也能读懂", async () => {
    const { token } = await login("a");
    const text = `<think>{先想想}</think>好的：${JSON.stringify({ ...CALL, say: "跟着{玩}" })}\n补充 {"x":1}`;
    reply = () => ({ json: { choices: [{ message: { content: text } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } });
    let v = await run(token, await open(token, ["xiaohei"]));
    if (!v.hand.log.length) v = await run(token, await (await action(req(token, { seq: v.hand.seq, type: "call" }), ctx(v.id))).json());
    expect(v.hand.log.find((e) => e.seat === 1)?.say).toBe("跟着{玩}");
  });

  it("高手档想不完时直接用备好的快答，不从头再等", async () => {
    const { token } = await login("a");
    await database().query("INSERT INTO settings (k, v) VALUES ('zjh_config', ?)", [JSON.stringify({ quickTimeoutMs: 500, levels: { hard: { timeoutMs: 800 } } })]);
    reply = (b) => (b.messages[1].content.includes("look（免费看牌") ? say({ ...CALL, action: "look" }) : b.enable_thinking === false ? say({ ...CALL, say: "快答" }) : say(CALL, 5000));
    let v = await run(token, await open(token, ["xiaohei"], { level: "hard" }));
    if (!v.hand.log.length) v = await (await action(req(token, { seq: v.hand.seq, type: "call" }), ctx(v.id))).json();
    const t0 = Date.now();
    v = await run(token, v);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(v.hand.log.find((e) => e.seat === 1 && e.type === "call")?.say).toBe("快答");
  });

  it("重复提交同一步只生效一次；别人的牌局读不到", async () => {
    const { token } = await login("a");
    const other = await login("b");
    const v = await run(token, await open(token, ["dizhu", "hemu"]));
    const body = { seq: v.hand.seq, type: "call" };
    const [x, y] = await Promise.all([action(req(token, body), ctx(v.id)), action(req(token, body), ctx(v.id))]);
    expect([x.status, y.status]).toEqual([200, 200]);
    const now: GameView = await (await get(req(token, undefined, "GET"), ctx(v.id))).json();
    expect(now.hand.log.filter((e) => e.seat === 0)).toHaveLength(1);
    expect((await get(req(other.token, undefined, "GET"), ctx(v.id))).status).toBe(404);
    expect((await action(req(other.token, body), ctx(v.id))).status).toBe(404);
  });

  it("弃牌后快进到结果，亮出全部底牌并记入战绩，再开下一局", async () => {
    const { token } = await login("a");
    let v = await run(token, await open(token, ["dizhu", "hemu", "xiaohei"]));
    expect((await step(req(token, { fast: true }), ctx(v.id))).status).toBe(200); // 轮到真人时不推进
    v = await (await action(req(token, { seq: v.hand.seq, type: "fold" }), ctx(v.id))).json();
    v = await run(token, v, true);
    expect(v.hand.result).toBeTruthy();
    expect(v.seats.every((s) => s.cards?.length === 3)).toBe(true);
    const s = await (await setup(req(token, undefined, "GET"))).json();
    expect(s.stats).toMatchObject({ hands: 1, wins: 0, net: -v.seats[0]!.bet });
    expect(s.currentGameId).toBe(v.id);
    const total = v.seats.reduce((a, x) => a + x.chips, 0);
    expect(total).toBe(4000);
    v = await (await next(req(token, { handNo: 1 }), ctx(v.id))).json();
    expect(v.hand.no).toBe(2);
    expect((await (await next(req(token, { handNo: 1 }), ctx(v.id))).json()).hand.no).toBe(2);
    expect((await end(req(token, undefined, "DELETE"), ctx(v.id))).status).toBe(200);
    expect((await action(req(token, { seq: 0, type: "call" }), ctx(v.id))).status).toBe(409);
  });

  it("普通用户只能选轻松和标准，且只用白名单模型", async () => {
    const { token } = await login("u", "user");
    await setUserModels(["qwen4-35b-a3b"]);
    const s = await (await setup(req(token, undefined, "GET"))).json();
    expect(s.levels.map((l: any) => l.key)).toEqual(["easy", "normal"]);
    expect(JSON.stringify(s.characters)).not.toContain("persona");
    expect((await create(req(token, conf(["dizhu"], { level: "hell" })))).status).toBe(403);
    await run(token, await open(token, ["dizhu", "hemu", "darouhe"]));
    expect(fake.calls.every((x) => x.body.model === "qwen4-35b-a3b")).toBe(true);
    expect((await saveChar(req(token, {}))).status).toBe(403);
  });

  it("管理员可以改角色和新建角色，模型必须已接入网关", async () => {
    const { token } = await login("a");
    const base = { name: "测试员", tagline: "", persona: "冷静", tips: "", model: "qwen-flash", avatar: "hemu", color: "#112233", enabled: false };
    expect((await saveChar(req(token, { ...base, model: "没有的模型" }))).status).toBe(400);
    const { characters } = await (await saveChar(req(token, base))).json();
    const made = characters.find((x: any) => x.name === "测试员");
    expect(made).toBeTruthy();
    expect((await create(req(token, conf([made.code])))).status).toBe(400); // 停用的不能上桌
  });
});

describe("思考结论落地", () => {
  const seat = (i: number) => ({ key: `p${i}`, name: `p${i}`, human: i === 0, chips: 1000 });
  const rules = { ante: 10, multiples: [1, 2, 5, 10], maxRounds: 10, compareFromRound: 2 };
  const h = startHand([0, 1, 2].map(seat), rules, 0, Array.from({ length: 52 }, (_, i) => i), 1);
  const d = (choice: any, unit = 10, look = false) => ({ look, lookThink: "", choice: { ifRaised: "call", say: "", think: "", ...choice }, unit, model: "m", ms: 1 });

  it("思考期间有人加注时改用备选动作", () => {
    const up = { ...h, unit: 50 };
    expect(applyDecision(up, d({ action: "call", ifRaised: "fold" })).seats[1]!.status).toBe("folded");
    expect(applyDecision(up, d({ action: "raise", to: 20, ifRaised: "raise" })).unit).toBe(100);
  });
  it("不合法的动作换成最接近的合法动作", () => {
    expect(applyDecision(h, d({ action: "compare", target: 2 })).log.at(-1)!.type).toBe("call");
    expect(applyDecision(h, d({ action: "raise", to: 9999 })).unit).toBe(100);
    expect(applyDecision(h, d({ action: "raise", to: 3 })).unit).toBe(20);
    expect(applyDecision(h, d({ action: "allin" })).unit).toBe(20);
  });
  it("单注已高过所有快捷档时，没给准数只加一倍，不会顶到最高", () => {
    const up = { ...h, unit: 60, rules: { ...rules, multiples: [2, 5], cap: 1000 } };
    expect(applyDecision(up, d({ action: "raise", to: 40, ifRaised: "raise" }, 60)).unit).toBe(120);
  });
  it("对手也能自己定加注数额", () => expect(applyDecision(h, d({ action: "raise", to: 37 })).unit).toBe(37));
  it("一起思考的名单到真人为止", () => {
    expect(upcoming(h).map((x) => x.seat)).toEqual([1, 2]);
    const folded = { ...h, seats: h.seats.map((s, i) => (i === 0 ? { ...s, status: "folded" as const } : s)) };
    expect(upcoming(folded).map((x) => x.seat)).toEqual([1, 2]);
  });
});

describe("台词和配置", () => {
  const pair9 = [c(9, 0), c(9, 1), c(13, 2)];
  it("报出真实牌型或点数的台词会被丢弃，撒谎和闲话保留", () => {
    for (const bad of ["对子9，先跟一手", "我有一对，怕不怕", "老K在手", "单9也敢跟", "两个9等你", "我拿99呢"]) expect(cleanSay(bad, pair9, true)).toBe("");
    for (const ok of ["跟一手看看", "我可是豹子哦", "加到90，怕了吧", "两三个回合见"]) expect(cleanSay(ok, pair9, true)).toBe(ok);
    expect(cleanSay("对子9", pair9, false)).toBe("对子9");
  });
  it("太长的台词在标点处收住，最多 20 个字", () => {
    expect(cleanSay("先闷一手跟到底，攒够底池好开饭，大家都别急着走啊", pair9, false)).toBe("先闷一手跟到底，攒够底池好开饭");
    expect(cleanSay("一二三四五六七八九十一二三四五六七八九十一二三", pair9, false)).toHaveLength(20);
  });
  it("各家模型用各自的思考参数，配置可以局部覆盖", () => {
    expect(thinkingParams(DEFAULT_CONFIG, "doubao-seed-2-1-lite-260915", "off")).toEqual({ thinking: { type: "disabled" } });
    expect(thinkingParams(DEFAULT_CONFIG, "qwen3.7-flash", "limited")).toEqual({ enable_thinking: true, thinking_budget: 500 });
    const m = mergeConfig(DEFAULT_CONFIG, { levels: { hell: { timeoutMs: 1 } }, defaults: { ante: 20 } });
    const bad = mergeConfig(DEFAULT_CONFIG, JSON.parse('{"levels":null,"defaults":5,"multiples":"x","__proto__":{"a":1},"多余":1}'));
    expect(bad).toEqual(DEFAULT_CONFIG);
    expect(mergeConfig(DEFAULT_CONFIG, null)).toEqual(DEFAULT_CONFIG);
    expect([m.levels.hell.timeoutMs, m.levels.hell.label, m.defaults.ante, m.defaults.chips]).toEqual([1, "地狱", 20, 1000]);
  });
});
