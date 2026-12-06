// 星座屋页面抓取：站点 TLS 需要 legacy renegotiation，Node fetch 默认拒绝，用 https 模块显式放开该选项
import https from "node:https";
import crypto from "node:crypto";
import { HttpError } from "./errors";
import type { Period } from "@/lib/horoscope/signs";

const PAGE_PATH: Record<Period, string> = { today: "", tomorrow: "1.html", week: "2.html", month: "3.html", year: "4.html" };

export function fetchPage(sign: string, period: Period): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      `https://www.xzw.com/fortune/${sign}/${PAGE_PATH[period]}`,
      {
        headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36", "accept-language": "zh-CN,zh;q=0.9" },
        secureOptions: crypto.constants.SSL_OP_LEGACY_SERVER_CONNECT,
        timeout: 15000,
      },
      (res) => {
        if (res.statusCode !== 200) { res.resume(); reject(new HttpError(502, "FORTUNE_FETCH_FAILED")); return; }
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("fortune fetch timeout")));
    req.on("error", reject);
  });
}
