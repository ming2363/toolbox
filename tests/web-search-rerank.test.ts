import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createProvider, createRoute } from "@/lib/server/ai/repo";
import { gatewayChat } from "@/lib/server/ai/gateway";

// 假 SearXNG：固定返回三条结果 A/B/C
let searxng: http.Server;
beforeAll(async () => {
  searxng = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ results: [
      { title: "A", content: "aaa", url: "u0" },
      { title: "B", content: "bbb", url: "u1" },
      { title: "C", content: "ccc", url: "u2" },
    ] }));
  });
  await new Promise<void>((r) => searxng.listen(0, "127.0.0.1", r));
  process.env.SEARXNG_URL = `http://127.0.0.1:${(searxng.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => searxng.close(() => r())));

let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
beforeEach(async () => {
  await resetDb();
  fake = await startFakeUpstream({
    "/chat/completions": (b) => {
      const hasTool = (b.messages ?? []).some((m: any) => m.role === "tool");
      if (!hasTool) return { json: { choices: [{ message: { tool_calls: [{ id: "c1", type: "function", function: { name: "web_search", arguments: '{"query":"拿铁热量"}' } }] } }], usage: { prompt_tokens: 5, completion_tokens: 2 } } };
      return { json: { choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 8, completion_tokens: 2 } } };
    },
    // 精排把顺序倒过来：C/B/A
    "/rerank": () => ({ json: { results: [{ index: 2, relevance_score: 0.9 }, { index: 1, relevance_score: 0.5 }, { index: 0, relevance_score: 0.1 }], usage: { total_tokens: 6 } } }),
  });
  const p = await createProvider({ name: "千问", baseUrl: fake.url, apiKey: "sk-q", models: ["m", "rr"] });
  await createRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 1, outputPrice: 2 });
});

const toolResults = () => {
  const second = fake.calls.filter((c) => c.path === "/chat/completions")[1]!;
  const toolMsg = second.body.messages.find((m: any) => m.role === "tool");
  return JSON.parse(toolMsg.content).results as Array<{ title: string }>;
};

describe("联网搜索精排", () => {
  it("配置精排后按相关度重排搜索结果", async () => {
    const p = (await import("@/lib/server/ai/repo")).listProviders;
    const prov = (await p())[0]!;
    await createRoute({ purpose: "rerank", providerId: prov.id, model: "rr", inputPrice: 0.8, outputPrice: 0 });
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    await gatewayChat({ user: u, appCode: "fate", purpose: "text" }, { messages: [{ role: "user", content: "拿铁热量" }] });
    expect(toolResults().map((r) => r.title)).toEqual(["C", "B", "A"]);
  });

  it("未配置精排时保留搜索原序", async () => {
    const u = await createUser({ username: "zm2", password: "secret123", nickname: "张明" });
    await gatewayChat({ user: u, appCode: "fate", purpose: "text" }, { messages: [{ role: "user", content: "拿铁热量" }] });
    expect(toolResults().map((r) => r.title)).toEqual(["A", "B", "C"]);
  });
});
