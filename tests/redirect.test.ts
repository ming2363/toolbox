import { describe, expect, it } from "vitest";
import { safeRedirect } from "@/lib/server/auth/redirect";

describe("站内跳转", () => {
  it.each([
    ["/health", "/health"],
    ["/health/ask?q=1", "/health/ask?q=1"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["https://evil.com", "/"],
    ["", "/"],
    [null, "/"],
  ])("%s → %s", (input, expected) => {
    expect(safeRedirect(input as string | null)).toBe(expected);
  });
});
