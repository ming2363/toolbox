import { describe, expect, it } from "vitest";
import { beijingHour, greeting } from "@/lib/server/time";

// 用 UTC 时刻构造北京时间：北京 = UTC+8
const at = (hour: number) => new Date(Date.UTC(2026, 10, 29, hour - 8, 30));

describe("北京时间与问候语", () => {
  it("beijingHour 用 24 小时制返回小时", () => {
    expect([0, 9, 12, 15, 20].map((h) => beijingHour(at(h)))).toEqual([0, 9, 12, 15, 20]);
  });

  it("问候语按小时分段", () => {
    expect(greeting(0)).toBe("夜深了");
    expect(greeting(9)).toBe("早上好");
    expect(greeting(12)).toBe("中午好");
    expect(greeting(15)).toBe("下午好");
    expect(greeting(20)).toBe("晚上好");
  });
});
