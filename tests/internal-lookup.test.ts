import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { listApps, resetAppSecret } from "@/lib/server/apps";
import { POST } from "@/app/api/internal/users/lookup/route";
import { database } from "@/lib/server/db";

let secret = "";
const req = (body: unknown, s = secret) => new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": s }, body: JSON.stringify(body) });

describe("按用户名查用户", () => {
  beforeEach(async () => {
    await resetDb();
    secret = await resetAppSecret((await listApps()).find((a) => a.code === "health")!.id);
  });

  it("返回昵称，不暴露角色与额度", async () => {
    const u = await createUser({ username: "linxiao", password: "secret123", nickname: "林晓" });
    expect(await (await POST(req({ username: "linxiao" }))).json()).toEqual({ userId: u.id, username: "linxiao", nickname: "林晓" });
  });

  it("不存在、已禁用、凭证错误", async () => {
    expect((await POST(req({ username: "nobody" }))).status).toBe(404);
    const u = await createUser({ username: "off", password: "secret123", nickname: "x" });
    await database().query("UPDATE users SET status = 'disabled' WHERE id = ?", [u.id]);
    expect((await POST(req({ username: "off" }))).status).toBe(404);
    expect((await POST(req({ username: "off" }, "bad"))).status).toBe(401);
  });
});
