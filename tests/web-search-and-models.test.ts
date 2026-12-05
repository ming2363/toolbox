import { describe, expect, it } from "vitest";
import { classifyModel } from "@/lib/server/ai/provider-models";
import { mergeWebSearchTool, parseSearchQuery, WEB_SEARCH_TOOL_NAME } from "@/lib/server/ai/web-search";

describe("classifyModel 模型按用途分类", () => {
  it("区分生图、实时音视频、多模态与纯文字模型", () => {
    expect(classifyModel("wan2.7-image", ["image-generation", "openai"])).toEqual(["image"]);
    expect(classifyModel("wan2.7-image-pro", [])).toEqual(["image"]);
    expect(classifyModel("gemini-4-live", ["gemini", "openai"])).toEqual([]);
    expect(classifyModel("gemini-4-hydrogen", ["gemini", "openai"])).toEqual(["text", "vision"]);
    expect(classifyModel("qwen4-max", ["openai"])).toEqual(["text", "vision"]);
    expect(classifyModel("deepseek-v4-pro", ["openai"])).toEqual(["text"]);
    expect(classifyModel("deepseek-v4.1-flash-1017", ["openai"])).toEqual(["text"]);
    expect(classifyModel("bge-m3-embedding", [])).toEqual(["embedding"]);
    expect(classifyModel("bge-reranker-v2", [])).toEqual(["rerank"]);
    expect(classifyModel("whisper-1", [])).toEqual(["asr"]);
  });
});

describe("web_search 工具辅助函数", () => {
  it("合并工具时不重复注入 web_search", () => {
    const existing = [{ type: "function", function: { name: "get_weights" } }];
    const merged = mergeWebSearchTool(existing);
    expect(merged).toHaveLength(2);
    expect((merged[1] as any).function.name).toBe(WEB_SEARCH_TOOL_NAME);
    expect(mergeWebSearchTool(merged)).toHaveLength(2);
  });

  it("解析标准与非标准查询参数", () => {
    expect(parseSearchQuery('{"query":"瑞幸 生椰拿铁 热量"}')).toBe("瑞幸 生椰拿铁 热量");
    expect(parseSearchQuery("普通关键词")).toBe("普通关键词");
  });
});
