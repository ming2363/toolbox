import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createProvider, createRoute, deleteRoute, getSetting, listModels, listProviders, listRoutes, resolveRoute, resolveTargets, setDefaultRoute, setSetting, updateProvider, updateRoute } from "@/lib/server/ai/repo";

describe("AI 仓储", () => {
  beforeEach(resetDb);

  it("供应商列表只暴露 Key 末 4 位", async () => {
    await createProvider({ name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", apiKey: "sk-123456789abcd", models: ["deepseek-chat"] });
    const [p] = await listProviders();
    expect(p!.keyLast4).toBe("abcd");
    expect(JSON.stringify(p)).not.toContain("sk-123456789");
  });

  it("路由解析出解密后的 Key；供应商停用后报 503", async () => {
    const p = await createProvider({ name: "DS", baseUrl: "https://x/v1", apiKey: "sk-secret", models: ["m1"] });
    await createRoute({ purpose: "text", providerId: p.id, model: "m1", label: "", inputPrice: 1, outputPrice: 2 });
    const r = await resolveRoute("text");
    expect(r.apiKey).toBe("sk-secret");
    expect(r.model).toBe("m1");
    expect((await listRoutes())[0]!.providerName).toBe("DS");
    await updateProvider(p.id, { enabled: false });
    await expect(resolveRoute("text")).rejects.toMatchObject({ status: 503 });
    await expect(resolveRoute("vision")).rejects.toMatchObject({ code: "ROUTE_NOT_CONFIGURED" });
  });

  it("接口类型：新建默认 openai，可建豆包语音供应商并修改；解析路由时带出 kind", async () => {
    const p = await createProvider({ name: "DS", baseUrl: "https://x/v1", apiKey: "sk-secret", models: ["m1"] });
    expect(p.kind).toBe("openai");
    const v = await createProvider({ name: "豆包语音", kind: "volc_asr", baseUrl: "wss://x/bigmodel_nostream", apiKey: "k-volc", models: ["volc.seedasr.sauc.duration"] });
    expect(v.kind).toBe("volc_asr");
    await updateProvider(p.id, { kind: "volc_asr" });
    expect((await listProviders()).find((x) => x.id === p.id)!.kind).toBe("volc_asr");
    await createRoute({ purpose: "asr", providerId: v.id, model: "volc.seedasr.sauc.duration", label: "", inputPrice: 1, outputPrice: 0 });
    expect((await resolveRoute("asr")).kind).toBe("volc_asr");
  });

  it("读写设置", async () => {
    expect(await getSetting("default_daily_tokens")).toBe(100000);
    await setSetting("global_daily_cost_cap", 35);
    expect(await getSetting("global_daily_cost_cap")).toBe(35);
  });
});

describe("多模型路由", () => {
  beforeEach(resetDb);

  async function setup() {
    const p = await createProvider({ name: "new-api", baseUrl: "https://x/v1", apiKey: "sk-secret", models: ["a", "b"] });
    return p;
  }

  it("createRoute：同一用途第一个模型自动设为默认，listRoutes 按默认、排序、id 排", async () => {
    const p = await setup();
    const a = await createRoute({ purpose: "vision", providerId: p.id, model: "a", label: "A", inputPrice: 1, outputPrice: 1, sort: 2 });
    const b = await createRoute({ purpose: "vision", providerId: p.id, model: "b", label: "B", inputPrice: 1, outputPrice: 1, sort: 1 });
    expect(a.isDefault).toBe(true);
    expect(b.isDefault).toBe(false);
    const list = await listRoutes();
    expect(list.map((r) => [r.model, r.isDefault])).toEqual([["a", true], ["b", false]]);
  });

  it("setDefaultRoute 后同用途只有一个默认；删默认后自动选下一个", async () => {
    const p = await setup();
    const a = await createRoute({ purpose: "vision", providerId: p.id, model: "a", label: "", inputPrice: 1, outputPrice: 1, sort: 0 });
    const b = await createRoute({ purpose: "vision", providerId: p.id, model: "b", label: "", inputPrice: 1, outputPrice: 1, sort: 1 });
    await setDefaultRoute(b.id);
    expect((await listRoutes()).filter((r) => r.isDefault).map((r) => r.model)).toEqual(["b"]);
    await deleteRoute(b.id);
    const after = (await listRoutes()).filter((r) => r.purpose === "vision");
    expect(after.map((r) => [r.model, r.isDefault])).toEqual([["a", true]]);
  });

  it("resolveTargets：不指定模型按默认 → 其余；指定模型排第一；未配置 503；模型不在列表 400", async () => {
    const p = await setup();
    await createRoute({ purpose: "vision", providerId: p.id, model: "a", label: "", inputPrice: 1, outputPrice: 1, sort: 0 });
    await createRoute({ purpose: "vision", providerId: p.id, model: "b", label: "", inputPrice: 1, outputPrice: 1, sort: 1 });
    expect((await resolveTargets("vision")).map((t) => t.model)).toEqual(["a", "b"]);
    expect((await resolveTargets("vision", "b")).map((t) => t.model)).toEqual(["b", "a"]);
    await expect(resolveTargets("text")).rejects.toMatchObject({ status: 503, code: "ROUTE_NOT_CONFIGURED" });
    await expect(resolveTargets("vision", "zzz")).rejects.toMatchObject({ status: 400, code: "MODEL_NOT_ALLOWED" });
    await updateProvider(p.id, { enabled: false });
    await expect(resolveTargets("vision")).rejects.toMatchObject({ status: 503 });
  });

  it("listModels 不含 Key", async () => {
    const p = await setup();
    await createRoute({ purpose: "text", providerId: p.id, model: "a", label: "A", inputPrice: 1, outputPrice: 1, sort: 0 });
    const m = await listModels("text");
    expect(m).toEqual([{ model: "a", label: "A", isDefault: true }]);
    expect(JSON.stringify(m)).not.toContain("sk-secret");
  });

  it("updateRoute 可改供应商、模型、显示名、单价、排序", async () => {
    const p = await setup();
    const r = await createRoute({ purpose: "text", providerId: p.id, model: "a", label: "A", inputPrice: 1, outputPrice: 1, sort: 0 });
    const p2 = await createProvider({ name: "p2", baseUrl: "https://y/v1", apiKey: "k2", models: ["a"] });
    await updateRoute(r.id, { providerId: p2.id, model: "b", label: "B", inputPrice: 2, outputPrice: 3, sort: 5 });
    const [x] = await listRoutes();
    expect(x).toMatchObject({ providerId: p2.id, model: "b", label: "B", inputPrice: 2, outputPrice: 3, sort: 5 });
  });
});
