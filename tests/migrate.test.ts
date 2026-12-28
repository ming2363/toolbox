import { beforeEach, describe, expect, it } from "vitest";
import { database } from "@/lib/server/db";
import { resetDb } from "./helpers/db";

describe("数据库迁移", () => {
  beforeEach(resetDb);

  it("一期全部表都已创建", async () => {
    const [rows] = await database().query<any[]>("SHOW TABLES");
    const names = rows.map((r) => Object.values(r)[0]);
    for (const t of ["users", "sessions", "login_attempts", "apps", "ai_providers", "ai_routes", "ai_calls", "settings"]) {
      expect(names).toContain(t);
    }
  });

  it("默认设置与应用登记存在", async () => {
    const [s] = await database().query<any[]>("SELECT k, v FROM settings ORDER BY k");
    expect(s).toEqual([{ k: "default_daily_tokens", v: "100000" }, { k: "global_daily_cost_cap", v: "50" }]);
    const [a] = await database().query<any[]>("SELECT code, enabled FROM apps ORDER BY sort");
    expect(a).toEqual([{ code: "health", enabled: 1 }, { code: "fate", enabled: 0 }, { code: "zjh", enabled: 1 }, { code: "mbti", enabled: 1 }, { code: "horoscope", enabled: 1 }, { code: "feedback", enabled: 1 }]);
  });
});
