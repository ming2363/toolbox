import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/server/crypto/secret-box";

describe("密钥加密", () => {
  it("加密后可解密，密文不含明文且每次不同", () => {
    const a = encrypt("sk-abc123");
    const b = encrypt("sk-abc123");
    expect(a).not.toContain("sk-abc123");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("sk-abc123");
  });

  it("篡改密文解密失败", () => {
    const a = encrypt("sk-abc123");
    const parts = a.split(":");
    parts[3] = parts[3]!.replace(/.$/, (c) => (c === "0" ? "1" : "0"));
    expect(() => decrypt(parts.join(":"))).toThrow();
  });
});
