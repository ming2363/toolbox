import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { GET } from "@/app/api/home/route";
import { database } from "@/lib/server/db";

describe("首页聚合接口", () => {
  beforeEach(resetDb);

  it("只返回已启用且可见的应用，并按用途汇总当日用量", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    await database().query("INSERT INTO ai_calls (user_id, app_code, purpose, model, input_tokens, output_tokens, status) VALUES (?, 'health', 'vision', 'm', 100, 20, 'ok'), (?, 'health', 'text', 'm', 30, 0, 'ok')", [u.id, u.id]);
    const body = await (await GET(new Request("http://localhost/api/home", { headers: { cookie: `tb_session=${token}` } }))).json();
    expect(body.apps.map((a: any) => a.code)).toEqual(["health", "zjh", "mbti", "horoscope", "feedback"]);
    expect(body.usage.usedTokens).toBe(150);
    expect(body.usage.byPurpose).toEqual(expect.arrayContaining([{ purpose: "vision", tokens: 120 }, { purpose: "text", tokens: 30 }]));
  });
});
