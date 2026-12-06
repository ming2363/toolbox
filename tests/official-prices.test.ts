import { describe, expect, it } from "vitest";
import { parseAliyunEmbedding, parseAliyunImage, parseAliyunSimple, parseAliyunTiered, parseDeepseek, parseGemini, parseKimi } from "@/lib/server/ai/official-prices";

// 片段取自真实官网页面结构（2026-12 抓取）
const SP = '<span class="help-letter-space"></span>';

describe("官网价解析", () => {
  it("DeepSeek 取缓存未命中高峰价并附空闲价", () => {
    const html = `<table><tr><td rowspan="2">百万tokens输入<br>（缓存未命中）</td><td>空闲时段</td><td>1元</td><td>4.5元</td></tr><tr><td>高峰时段</td><td>2元</td><td>9.0元</td></tr><tr><td rowspan="2">百万tokens输出</td><td>空闲时段</td><td>4元</td><td>13.5元</td></tr><tr><td>高峰时段</td><td>8元</td><td>27.0元</td></tr></table>`;
    const p = parseDeepseek(html);
    expect(p["deepseek-flash"]).toMatchObject({ input: 2, output: 8, currency: "CNY" });
    expect(p["deepseek-v4.1-flash-1017"]).toEqual(p["deepseek-flash"]);
    expect(p["deepseek-v4-pro"]).toMatchObject({ input: 9, output: 27 });
    expect(p["deepseek-flash"]?.note).toContain("1/4");
  });

  it("Gemini 按模型小节取美元价", () => {
    const md = `## Gemini 4 Hydrogen {% id="gemini-4-hydrogen" %}\n* Input price\n* Free of charge\n* $1.50\n---\n* Output price (including thinking tokens)\n* Free of charge\n* $7.50\n## Gemini 4 Carbon {% id="gemini-4-carbon" %}\n* Input price\n* Free of charge\n* $0.50\n* Output price\n* $3.00\n`;
    const p = parseGemini(md);
    expect(p["gemini-4-hydrogen"]).toMatchObject({ input: 1.5, output: 7.5, currency: "USD" });
    expect(p["gemini-4-carbon"]).toMatchObject({ input: 0.5, output: 3 });
    expect(p["gemini-4-neon"]).toBeUndefined();
  });

  it("百炼阶梯价取首档", () => {
    const html = `<td><p>0&lt;Token≤1M</p></td><td><p>10${SP}元</p></td><td><p>30${SP}元</p></td>`;
    expect(parseAliyunTiered(html)).toEqual({ input: 10, output: 30 });
  });

  it("百炼简单价从模型价格节取输入输出", () => {
    const html = `<h2>模型价格</h2><p>说明</p><td><p>输入</p></td><td><p>0.4</p></td><td><p>每百万${SP}tokens</p></td><td><p>输出</p></td><td><p>2.4</p></td><td><p>每百万${SP}tokens</p></td>`;
    expect(parseAliyunSimple(html)).toEqual({ input: 0.4, output: 2.4 });
  });

  it("百炼生图取每张价", () => {
    expect(parseAliyunImage(`<td><p>图片生成</p></td><td><p>0.5</p></td><td><p>每张</p></td>`)).toBe(0.5);
  });

  it("百炼向量文本价换算为每百万", () => {
    const html = `<td><p>qwen3-vl-embedding</p></td><td><p>2560</p></td><td><p>图片/视频：0.0018${SP}元</p><p>文本：0.0007${SP}元</p></td>`;
    expect(parseAliyunEmbedding(html)).toBeCloseTo(0.7);
  });

  it("Kimi 从内嵌 JSX 行取输入输出", () => {
    const html = "rows:[[_jsx(_components.a,{href:`/guide/kimi-k3-1-pro-quickstart`,children:`kimi-k3.1-pro`}),`¥13.00 / MTok`,`¥68.00 / MTok`,`¥1.30 / MTok`]]";
    expect(parseKimi(html)).toEqual({ input: 13, output: 68 });
  });

  it("结构变化时返回空而不是抛错", () => {
    expect(parseDeepseek("<html>改版了</html>")).toEqual({});
    expect(parseGemini("")).toEqual({});
    expect(parseAliyunTiered("")).toBeNull();
    expect(parseAliyunSimple("")).toBeNull();
    expect(parseAliyunImage("")).toBeNull();
    expect(parseAliyunEmbedding("")).toBeNull();
    expect(parseKimi("")).toBeNull();
  });
});
