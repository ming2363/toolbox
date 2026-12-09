import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { parseFortune, parseReading, periodKey, getFortune, widgetData } from "@/lib/server/horoscope";
import { signByBirthday } from "@/lib/horoscope/signs";
import { GET as fortuneGet } from "@/app/api/horoscope/fortune/route";
import { GET as meGet, PUT as mePut } from "@/app/api/horoscope/me/route";
import { GET as chatsGet, DELETE as chatsDel } from "@/app/api/horoscope/chats/route";
import { GET as widgetGet } from "@/app/api/horoscope/widget/route";
import { addChat } from "@/lib/server/horoscope";
import { database } from "@/lib/server/db";
import { fetchPage } from "@/lib/server/horoscope-fetch";

vi.mock("@/lib/server/horoscope-fetch", () => ({ fetchPage: vi.fn() }));

const todayHtml = readFileSync(new URL("./helpers/fixtures/horoscope-today.html", import.meta.url), "utf-8");
const weekHtml = readFileSync(new URL("./helpers/fixtures/horoscope-week.html", import.meta.url), "utf-8");
const realFetch = globalThis.fetch;

const req = (method: string, token: string, body?: unknown) =>
  new Request("http://x", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

async function newUser(name = "hz") {
  const u = await createUser({ username: name, password: "secret123", nickname: name });
  const { token } = await createSession(u.id, {});
  return { u, token };
}

beforeEach(async () => { await resetDb(); });
afterEach(() => { globalThis.fetch = realFetch; vi.mocked(fetchPage).mockReset(); vi.restoreAllMocks(); });

describe("parseFortune", () => {
  it("今日页：星级/指数/幸运信息/短评/五段/走势", () => {
    const d = parseFortune(todayHtml);
    expect(d.stars).toEqual({ all: 4, love: 3, work: 4, money: 1 });
    expect(d.indices).toEqual({ health: 67, talk: 63 });
    expect(d.lucky).toEqual({ color: "湖蓝", number: 23, match: "天秤座" });
    expect(d.quote).toBe("调整心态稳定情绪");
    expect(d.dateLabel).toBe("12月7日");
    expect(d.paras).toHaveLength(5);
    expect(d.paras[0]!.title).toBe("综合运势");
    expect(d.paras[0]!.text).not.toContain("星&座&屋");
    expect(d.paras[0]!.text).not.toContain("<");
    expect(d.trend).toHaveLength(6);
    expect(d.trend![0]!.name).toBe("综合");
    expect(d.trend![0]!.data).toHaveLength(8);
  });
  it("本周页：只有五段详解", () => {
    const d = parseFortune(weekHtml);
    expect(d.stars).toEqual({ all: 4, love: 3, work: 2, money: 4, health: 3 });
    expect(d.lucky).toEqual({ color: "湖蓝", match: "双子座" });
    expect(d.indices).toBeUndefined();
    expect(d.paras).toHaveLength(5);
    expect(d.paras[3]!.text).toContain("大吉");
  });
  it("结构变化时抛错而不是给半截数据", () => {
    expect(() => parseFortune("<html><body>gone</body></html>")).toThrow();
  });
});

describe("periodKey", () => {
  it("按北京时间切日/周/月/年", () => {
    const now = new Date("2026-12-07T16:00:00Z"); // 北京 12-08 00:00
    expect(periodKey("today", now)).toBe("2026-12-08");
    expect(periodKey("tomorrow", now)).toBe("2026-12-09");
    expect(periodKey("week", now)).toBe("2026-12-07");
    expect(periodKey("month", now)).toBe("2026-12");
    expect(periodKey("year", now)).toBe("2026");
    const sun = new Date("2026-12-06T16:00:00Z"); // 北京 12-07 周一
    expect(periodKey("week", sun)).toBe("2026-12-07");
  });
});

describe("signByBirthday", () => {
  it("边界与摩羯跨年", () => {
    expect(signByBirthday(8, 10)?.slug).toBe("leo");
    expect(signByBirthday(3, 20)?.slug).toBe("pisces");
    expect(signByBirthday(3, 21)?.slug).toBe("aries");
    expect(signByBirthday(12, 22)?.slug).toBe("capricorn");
    expect(signByBirthday(1, 19)?.slug).toBe("capricorn");
    expect(signByBirthday(1, 20)?.slug).toBe("aquarius");
  });
});

describe("horoscope API", () => {
  it("选星座→运势缓存→首页卡片→问答记录清空", async () => {
    const { u, token } = await newUser();
    vi.mocked(fetchPage).mockResolvedValue(todayHtml);

    expect((await meGet(req("GET", token))).status).toBe(200);
    expect(await (await meGet(req("GET", token))).json()).toEqual({ sign: null });
    expect((await mePut(req("PUT", token, { sign: "nope" }))).status).toBe(400);
    expect((await mePut(req("PUT", token, { sign: "leo" }))).status).toBe(200);

    const fr = await fortuneGet(new Request("http://x/api/horoscope/fortune?sign=leo&period=today", { headers: { cookie: `tb_session=${token}` } }));
    expect(fr.status).toBe(200);
    const fd = await fr.json();
    expect(fd.data.stars.all).toBe(4);
    expect(fd.stale).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    // 第二次命中缓存，不再抓
    await fortuneGet(new Request("http://x/api/horoscope/fortune?sign=leo&period=today", { headers: { cookie: `tb_session=${token}` } }));
    expect(fetchPage).toHaveBeenCalledTimes(1);

    const w = await (await widgetGet(req("GET", token))).json();
    expect(w.items).toHaveLength(4);
    expect(w.items[0].value).toBe("★★★★☆");

    await addChat(u.id, "user", "leo", "today", "财运怎么样");
    await addChat(u.id, "assistant", "leo", "today", "财富 1 星，宜守。");
    const cs = await (await chatsGet(req("GET", token))).json();
    expect(cs.messages).toHaveLength(2);
    expect((await chatsDel(req("DELETE", token))).status).toBe(200);
    expect((await (await chatsGet(req("GET", token))).json()).messages).toHaveLength(0);
  });
  it("抓取失败且无缓存时报错；有缓存时回退旧数据", async () => {
    const { token } = await newUser("hz2");
    await mePut(req("PUT", token, { sign: "leo" }));
    vi.mocked(fetchPage).mockResolvedValue(todayHtml);
    await getFortune("leo", "today");
    await database().query("UPDATE horoscope_fortunes SET fetched_at = fetched_at - INTERVAL 7 HOUR");
    vi.mocked(fetchPage).mockRejectedValue(new Error("network down"));
    const stale = await getFortune("leo", "today");
    expect(stale.stale).toBe(true);
    expect(stale.data.stars!.all).toBe(4);
    const bad = await fortuneGet(new Request("http://x/api/horoscope/fortune?sign=aries&period=today", { headers: { cookie: `tb_session=${token}` } }));
    expect(bad.status).toBe(502);
  });
  it("未选星座时卡片给空态", async () => {
    const { token } = await newUser("hz3");
    const w = await (await widgetGet(req("GET", token))).json();
    expect(w.items).toEqual([]);
    expect(w.empty).toContain("选择你的星座");
  });
});

describe("parseReading", () => {
  const ok = {
    opening: "狮子座本周可以做些让自己感觉快乐的事情。",
    sections: [
      { key: "all", text: "本周狮子座可以多发挥自己的创意。" },
      { key: "single", text: "单身的狮子座，本周桃花来得快。" },
      { key: "couple", text: "有伴侣的狮子座，本周可以摊开聊期待。" },
      { key: "work", text: "工作方面，留意和上级的沟通。" },
      { key: "money", text: "财运方面，容易冲动消费。" },
      { key: "health", text: "健康方面，留意骨关节与皮肤。" },
    ],
    slogan: "只问热烈，不问归途",
  };
  it("合法 JSON 与代码围栏都能解析", () => {
    expect(parseReading(JSON.stringify(ok))?.sections).toHaveLength(6);
    expect(parseReading("```json\n" + JSON.stringify(ok) + "\n```")?.slogan).toBe("只问热烈，不问归途");
  });
  it("场景段不足五个、缺口号、非法 JSON 均返回 null", () => {
    expect(parseReading(JSON.stringify({ ...ok, sections: ok.sections.slice(0, 4) }))).toBeNull();
    expect(parseReading(JSON.stringify({ ...ok, slogan: "  " }))).toBeNull();
    expect(parseReading("不是 JSON")).toBeNull();
  });
  it("过滤未知 key 与空文本段", () => {
    const r = parseReading(JSON.stringify({ ...ok, sections: [...ok.sections, { key: "xxx", text: "杂项" }, { key: "study", text: "  " }] }));
    expect(r?.sections).toHaveLength(6);
  });
});
