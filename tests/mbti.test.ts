import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { createProvider, createRoute } from "@/lib/server/ai/repo";
import { DIM_IDS, EXT_QUESTIONS, QUESTIONS, scoreAnswers, scoreAnswers64, subtypeLabel } from "@/lib/mbti/bank";
import { GET as list, POST as create } from "@/app/api/mbti/tests/route";
import { GET as get, DELETE as del } from "@/app/api/mbti/tests/[id]/route";
import { POST as interpret } from "@/app/api/mbti/tests/[id]/interpret/route";
import { GET as imgGet, POST as imgPost } from "@/app/api/mbti/tests/[id]/image/route";

const INTERP = "## 性格底色\n你是一个安静而坚定的人。\n\n## 优势与盲点\n你擅长洞察，但容易想太多。";
let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let imageUrl = "https://dashscope-result.oss-cn-beijing.aliyuncs.com/a.png";
const realFetch = globalThis.fetch;

const req = (method: string, token: string, body?: unknown) =>
  new Request("http://x", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const ctx = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });

async function newUser(name = "u") {
  const u = await createUser({ username: name, password: "secret123", nickname: name });
  const { token } = await createSession(u.id, {});
  return { u, token };
}

beforeEach(async () => {
  await resetDb();
  imageUrl = "https://dashscope-result.oss-cn-beijing.aliyuncs.com/a.png";
  fake = await startFakeUpstream({
    "/chat/completions": () => ({ json: { choices: [{ message: { content: INTERP } }], usage: { prompt_tokens: 10, completion_tokens: 20 } } }),
    "/images/generations": () => ({ json: { data: [{ url: imageUrl }] } }),
  });
  const p = await createProvider({ name: "P", baseUrl: fake.url, apiKey: "sk", models: ["m"] });
  await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 2 });
  await createRoute({ purpose: "image", providerId: p.id, model: "m", inputPrice: 0.2, outputPrice: 0 });
});
afterEach(async () => { vi.restoreAllMocks(); await fake.close(); });

describe("OEJTS 计分", () => {
  it("全 1 取左极 ESFJ，全 5 取右极 INTP", () => {
    expect(scoreAnswers(Array(32).fill(1)).type).toBe("ESFJ");
    expect(scoreAnswers(Array(32).fill(5)).type).toBe("INTP");
  });

  it("维度 24 分（中点）取左极，25 分取右极", () => {
    const a = Array(32).fill(1);
    DIM_IDS.EI.forEach((id) => { a[QUESTIONS.findIndex((q) => q.id === id)] = 3; });
    expect(scoreAnswers(a).scores.EI).toBe(24);
    expect(scoreAnswers(a).type).toBe("ESFJ");
    a[QUESTIONS.findIndex((q) => q.id === DIM_IDS.EI[0])] = 4;
    expect(scoreAnswers(a).type).toBe("ISFJ");
  });

  it("每维得分等于对应 8 题之和", () => {
    const a = QUESTIONS.map((q) => (q.id % 5) + 1);
    const { scores } = scoreAnswers(a);
    for (const [dim, ids] of Object.entries(DIM_IDS)) {
      expect(scores[dim as keyof typeof scores]).toBe(ids.reduce((s, id) => s + a[QUESTIONS.findIndex((q) => q.id === id)]!, 0));
    }
  });
});

describe("MBTI 接口", () => {
  it("答案缺失或越界返回 400", async () => {
    const { token } = await newUser();
    expect((await create(req("POST", token, { answers: Array(31).fill(1) }))).status).toBe(400);
    expect((await create(req("POST", token, { answers: Array(32).fill(6) }))).status).toBe(400);
  });

  it("提交后落库，列表与详情只含本人记录", async () => {
    const { token } = await newUser();
    const other = await newUser("v");
    const res = await create(req("POST", token, { answers: Array(32).fill(5) }));
    expect(res.status).toBe(200);
    const { id, type } = await res.json();
    expect(type).toBe("INTP");
    expect((await (await list(req("GET", token))).json()).tests).toHaveLength(1);
    expect((await (await list(req("GET", other.token))).json()).tests).toHaveLength(0);
    const detail = await (await get(req("GET", token), ctx(id))).json();
    expect(detail.type).toBe("INTP");
    expect(detail.scores).toEqual({ EI: 40, SN: 40, TF: 40, JP: 40 });
    expect(detail.meta.name).toBe("逻辑学家");
    expect((await get(req("GET", other.token), ctx(id))).status).toBe(404);
    expect((await del(req("DELETE", token), ctx(id))).status).toBe(200);
    expect((await get(req("GET", token), ctx(id))).status).toBe(404);
  });

  it("AI 解读生成一次后落库复用，不再调模型", async () => {
    const { token } = await newUser();
    const { id } = await (await create(req("POST", token, { answers: Array(32).fill(1) }))).json();
    const first = await interpret(req("POST", token), ctx(id));
    expect(first.status).toBe(200);
    expect((await first.json()).text).toBe(INTERP);
    const calls = fake.calls.filter((c) => c.path === "/chat/completions").length;
    expect(calls).toBe(1);
    const second = await interpret(req("POST", token), ctx(id));
    expect((await second.json()).text).toBe(INTERP);
    expect(fake.calls.filter((c) => c.path === "/chat/completions").length).toBe(calls);
  });

  it("画像生成落库后可读取，重复生成不再调模型；非白名单域名拒绝", async () => {
    const { token } = await newUser();
    const { id } = await (await create(req("POST", token, { answers: Array(32).fill(1) }))).json();
    imageUrl = "https://evil.example.com/a.png";
    expect((await imgPost(req("POST", token), ctx(id))).status).toBe(502);
    imageUrl = "https://dashscope-result.oss-cn-beijing.aliyuncs.com/a.png";
    const bytes = Buffer.from([137, 80, 78, 71, 1, 2, 3]);
    vi.spyOn(globalThis, "fetch").mockImplementation((input: any, init?: any) =>
      String(input).includes("aliyuncs.com")
        ? Promise.resolve(new Response(bytes, { headers: { "content-type": "image/png" } }))
        : realFetch(input, init));
    expect((await imgPost(req("POST", token), ctx(id))).status).toBe(200);
    const got = await imgGet(req("GET", token), ctx(id));
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await got.arrayBuffer())).toEqual(bytes);
    const n = fake.calls.filter((c) => c.path === "/images/generations").length;
    expect((await imgPost(req("POST", token), ctx(id))).status).toBe(200);
    expect(fake.calls.filter((c) => c.path === "/images/generations").length).toBe(n);
  });
});

describe("64 型计分与接口", () => {
  // 把某附加维度全部答成右极（keyed 正向答 5、反向答 1）或左极
  const extAnswers = (ao: "left" | "right" | "mid", hc: "left" | "right" | "mid") => {
    const a = Array(48).fill(3);
    for (const q of EXT_QUESTIONS) {
      const target = q.dim === "AO" ? ao : hc;
      if (target === "mid") continue;
      const towardRight = target === "right";
      a[q.id - 1] = q.keyed === 1 ? (towardRight ? 5 : 1) : (towardRight ? 1 : 5);
    }
    return a;
  };

  it("附加维度按 keyed 正反向计分，>24 取右极", () => {
    const r = scoreAnswers64(extAnswers("right", "left"));
    expect(r.scores.AO).toBe(40);
    expect(r.scores.HC).toBe(8);
    expect(r.type).toBe("ESFJ-O-C");
    const l = scoreAnswers64(extAnswers("left", "right"));
    expect(l.type).toBe("ESFJ-A-H");
  });

  it("附加维度中点 24 取左极，前 32 题计分与 16 型一致", () => {
    const a = [...Array(32).fill(5), ...extAnswers("mid", "mid").slice(32)];
    const r = scoreAnswers64(a);
    expect(r.scores.AO).toBe(24);
    expect(r.scores.HC).toBe(24);
    expect(r.type).toBe("INTP-A-C");
    expect(r.scores.EI).toBe(scoreAnswers(a.slice(0, 32)).scores.EI);
  });

  it("subtypeLabel 只对 8 字符类型串返回亚型", () => {
    expect(subtypeLabel("INTJ-A-H")).toBe("果断·温暖");
    expect(subtypeLabel("INTJ")).toBe("");
  });

  it("kind=64 落库 48 题与 8 字符类型，答案长度不符返回 400", async () => {
    const { token } = await newUser();
    expect((await create(req("POST", token, { answers: Array(32).fill(1), kind: "64" }))).status).toBe(400);
    expect((await create(req("POST", token, { answers: Array(48).fill(1) }))).status).toBe(400);
    expect((await create(req("POST", token, { answers: Array(48).fill(1), kind: "32" }))).status).toBe(400);
    const res = await create(req("POST", token, { answers: extAnswers("right", "right"), kind: "64" }));
    expect(res.status).toBe(200);
    const { id, type } = await res.json();
    expect(type).toBe("ESFJ-O-H");
    const detail = await (await get(req("GET", token), ctx(id))).json();
    expect(detail.kind).toBe("64");
    expect(detail.meta.name).toBe("执政官");
    expect(detail.scores.HC).toBe(40);
    const rows = (await (await list(req("GET", token))).json()).tests;
    expect(rows[0].kind).toBe("64");
    const interp = await interpret(req("POST", token), ctx(id));
    expect(interp.status).toBe(200);
    expect((await interp.json()).text).toBe(INTERP);
  });
});
