"use client";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { PURPOSE_LABEL } from "@/lib/purposes";

type Provider = { id: number; name: string; kind: "openai" | "volc_asr"; baseUrl: string; keyLast4: string; models: string[]; enabled: boolean };
type Route = { id: number; purpose: string; providerId: number; providerName: string; model: string; label: string; isDefault: boolean; sort: number; inputPrice: number; outputPrice: number };
type Call = { time: string; username: string; appCode: string; purpose: string; model: string; tokens: number; cost: number; status: string };
type Settings = { defaultDailyTokens: number; globalDailyCostCap: number; costToday: number };
type ProvForm = { name: string; kind: "openai" | "volc_asr"; baseUrl: string; apiKey: string; models: string; enabled: boolean };
const KIND_LABEL = { openai: "OpenAI 兼容", volc_asr: "豆包语音" };

const PURPOSE = PURPOSE_LABEL;
const ORDER = ["vision", "text", "search", "embedding", "rerank", "asr", "image"];
type RouteForm = { id: number | null; purpose: string; providerId: string; model: string; label: string; inputPrice: string; outputPrice: string; sort: string };
// 单价口径：生图元/张、语音元/小时、其余元/百万 Token
const priceText = (p: string, r: Pick<Route, "inputPrice" | "outputPrice">) => (p === "image" ? `${r.inputPrice} 元/张` : p === "asr" ? `${r.inputPrice} 元/小时` : `${r.outputPrice > 0 ? `${r.inputPrice} / ${r.outputPrice}` : r.inputPrice} 元/百万`);
const chev = <svg className="chev" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M1 1l5 5-5 5" /></svg>;
// 0 显示 0.00；大于 0 且小于 1 分钱时才显示 4 位小数
const yuan = (n: number) => (n === 0 ? "0.00" : n < 0.01 ? n.toFixed(4) : n.toFixed(2));

// 标记移植自 prototype/v2/admin/ai.html：额度与费用、用途路由、模型供应商、调用记录
export function AiClient() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [calls, setCalls] = useState<{ summary: { count: number; tokens: number; cost: number }; calls: Call[] } | null>(null);
  const [form, setForm] = useState<{ defaultDailyTokens: string; globalDailyCostCap: string } | null>(null);
  const [routeForm, setRouteForm] = useState<RouteForm | null>(null);
  const [provForm, setProvForm] = useState<{ id: number | null } & ProvForm | null>(null);
  const [err, setErr] = useState("");

  async function load() {
    const [s, p, r, c] = await Promise.all([fetch("/api/admin/settings"), fetch("/api/admin/providers"), fetch("/api/admin/routes"), fetch("/api/admin/calls")].map((x) => x.then((y) => y.json())));
    setSettings(s); setProviders(p.providers ?? []); setRoutes(r.routes ?? []); setCalls(c);
  }
  useEffect(() => { void load(); }, []);

  async function saveSettings() {
    if (!form) return;
    const r = await fetch("/api/admin/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ defaultDailyTokens: Number(form.defaultDailyTokens), globalDailyCostCap: Number(form.globalDailyCostCap) }) });
    if (!r.ok) { setErr("保存失败"); return; }
    setForm(null); await load();
  }
  async function saveRoute() {
    if (!routeForm) return;
    const body = { purpose: routeForm.purpose, providerId: Number(routeForm.providerId), model: routeForm.model.trim(), label: routeForm.label.trim(), inputPrice: Number(routeForm.inputPrice), outputPrice: routeForm.purpose === "asr" ? 0 : Number(routeForm.outputPrice), sort: Number(routeForm.sort) };
    const r = await fetch(routeForm.id ? `/api/admin/routes/${routeForm.id}` : "/api/admin/routes", { method: routeForm.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(r.status === 409 ? "这个用途已经配了这个模型" : routeForm.id ? "保存失败" : "添加失败"); return; }
    setRouteForm(null); await load();
  }
  async function makeDefault(id: number) {
    const r = await fetch(`/api/admin/routes/${id}/default`, { method: "POST" });
    if (!r.ok) { setErr("设置失败"); return; }
    await load();
  }
  async function removeRoute(id: number) {
    const r = await fetch(`/api/admin/routes/${id}`, { method: "DELETE" });
    if (!r.ok) { setErr("删除失败"); return; }
    await load();
  }
  async function saveProvider() {
    if (!provForm) return;
    const body = { name: provForm.name, kind: provForm.kind, baseUrl: provForm.baseUrl, models: provForm.models.split(/[,，]/).map((m) => m.trim()).filter(Boolean), enabled: provForm.enabled, ...(provForm.apiKey ? { apiKey: provForm.apiKey } : {}) };
    const r = await fetch(provForm.id ? `/api/admin/providers/${provForm.id}` : "/api/admin/providers", { method: provForm.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(provForm.id ? "保存失败" : "新增失败"); return; }
    setProvForm(null); await load();
  }
  // 已配置则带出原值，未配置则空表单
  // asr 可选全部供应商，其余用途只列 OpenAI 兼容的
  const routeProviders = (purpose: string) => (purpose === "asr" ? providers : providers.filter((p) => p.kind === "openai"));
  function openRoute(purpose: string, x?: Route) { const list = routeProviders(purpose); setErr(""); setRouteForm({ id: x?.id ?? null, purpose, providerId: x ? String(x.providerId) : list[0] ? String(list[0].id) : "", model: x?.model ?? "", label: x?.label ?? "", inputPrice: x ? String(x.inputPrice) : "", outputPrice: x ? String(x.outputPrice) : "", sort: String(x?.sort ?? 0) }); }
  function openProvider(p?: Provider) { setErr(""); setProvForm({ id: p?.id ?? null, name: p?.name ?? "", kind: p?.kind ?? "openai", baseUrl: p?.baseUrl ?? "", apiKey: "", models: p?.models.join(", ") ?? "", enabled: p?.enabled ?? true }); }

  return (
    <div className="stack">
      <div className="ai-grid">
        <section className="stack" style={{ gap: 20 }}>
          <div className="sec-h"><h2>用途路由</h2><span className="meta">按用途分发调用</span></div>
          {ORDER.map((p) => { const list = routes.filter((r) => r.purpose === p); return (
            <div key={p}>
              <div className="sec-h"><h2 style={{ fontSize: 17 }}>{PURPOSE[p]}</h2></div>
              <div className="group">
                {list.length === 0 && <div className="empty-box">还没有配置模型</div>}
                {list.map((r) => (
                  <div key={r.id} className="row route-row">
                    <button type="button" className="route-main" onClick={() => openRoute(p, r)}>
                      <div className="body">
                        <div className="title">{r.label}{r.isDefault && <span className="def-tag">默认</span>}</div>
                        <div className="sub num">{r.providerName} · {priceText(p, r)}</div>
                        <div className="sub num" style={{ fontSize: 12 }}>{r.model}</div>
                      </div>
                    </button>
                    {!r.isDefault && <button type="button" className="text-btn route-act" onClick={() => void makeDefault(r.id)}>设为默认</button>}
                    <button type="button" className="text-btn route-act" onClick={() => openRoute(p, r)}>编辑</button>
                    <button type="button" className="text-btn route-act danger" onClick={() => void removeRoute(r.id)}>删除</button>
                  </div>
                ))}
                <button type="button" className="row" onClick={() => openRoute(p)}><div className="body"><div className="title" style={{ color: "var(--tint)" }}>添加模型</div></div></button>
              </div>
            </div>
          ); })}
        </section>
        <div className="stack">
          <section>
            <div className="sec-h"><h2>额度与费用</h2><button type="button" className="link" onClick={() => { setErr(""); setForm({ defaultDailyTokens: String(settings?.defaultDailyTokens ?? 100000), globalDailyCostCap: String(settings?.globalDailyCostCap ?? 20) }); }}>设置</button></div>
            <div className="group">
              <div className="budget-top">
                <div className="head num"><div><div className="muted" style={{ fontSize: 12, marginBottom: 2 }}>今日已花</div><div className="spent">{settings ? yuan(settings.costToday) : ""}<small>元</small></div></div><span className="muted" style={{ fontSize: 13 }}>全站每日上限 {settings?.globalDailyCostCap ?? ""} 元</span></div>
                <div className="bar"><i style={{ width: settings ? `${Math.min(100, (settings.costToday / settings.globalDailyCostCap) * 100)}%` : 0, background: "var(--brand)" }} /></div>
              </div>
              <button type="button" className="row" onClick={() => { setErr(""); setForm({ defaultDailyTokens: String(settings?.defaultDailyTokens ?? 100000), globalDailyCostCap: String(settings?.globalDailyCostCap ?? 20) }); }}><div className="body"><div className="title">默认每日 Token</div></div><span className="val num">{settings?.defaultDailyTokens.toLocaleString()}</span>{chev}</button>
              <button type="button" className="row" onClick={() => { setErr(""); setForm({ defaultDailyTokens: String(settings?.defaultDailyTokens ?? 100000), globalDailyCostCap: String(settings?.globalDailyCostCap ?? 20) }); }}><div className="body"><div className="title">全站每日费用上限</div></div><span className="val num">{settings?.globalDailyCostCap} 元</span>{chev}</button>
            </div>
          </section>
          <section>
            <div className="sec-h"><h2>模型供应商</h2><button type="button" className="link" onClick={() => openProvider()}>新增</button></div>
            <div className="group">
              {providers.length === 0 && <div className="empty-box">还没有供应商</div>}
              {providers.map((p) => (
                <button key={p.id} type="button" className="row" onClick={() => openProvider(p)}>
                  <div className="body"><div className="title">{p.name}{p.enabled ? "" : "（已停用）"}</div><div className="sub num">{KIND_LABEL[p.kind]} · Key ••••{p.keyLast4} · {p.models.join(", ")}</div></div>
                  <span className="val num" style={{ fontSize: 14 }}>••••{p.keyLast4}</span>{chev}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
      <section>
        <div className="sec-h"><h2>调用记录</h2><span className="meta">今日</span></div>
        <div className="group">
          <div className="sum-strip num">
            <div className="sum-cell"><div className="k">今日次数</div><div className="v">{calls?.summary.count ?? 0}<small>次</small></div></div>
            <div className="sum-cell"><div className="k">今日 Token</div><div className="v">{calls?.summary.tokens.toLocaleString() ?? 0}</div></div>
            <div className="sum-cell"><div className="k">今日费用</div><div className="v">{calls ? yuan(calls.summary.cost) : ""}<small>元</small></div></div>
          </div>
          <div className="calls-table-wrap">
            <table className="c-table">
              <thead><tr><th>时间</th><th>用户</th><th>应用</th><th>用途</th><th>模型</th><th>Token</th><th>费用</th><th>状态</th></tr></thead>
              <tbody>
                {calls?.calls.length === 0 && <tr><td colSpan={8} className="empty-box">今日暂无调用</td></tr>}
                {calls?.calls.map((c, i) => <tr key={i} className="num"><td className="muted">{c.time}</td><td>{c.username}</td><td>{c.appCode}</td><td>{PURPOSE[c.purpose] ?? c.purpose}</td><td>{c.model}</td><td>{c.tokens.toLocaleString()}</td><td>{yuan(c.cost)}</td><td className={c.status === "ok" ? "st-ok" : "st-err"}>{c.status === "ok" ? "成功" : "失败"}</td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="calls-mobile">
            {calls?.calls.length === 0 && <div className="empty-box">今日暂无调用</div>}
            {calls?.calls.map((c, i) => (
              <div key={i} className="row"><div className="body"><div className="title">{PURPOSE[c.purpose] ?? c.purpose} · {c.username}</div><div className="sub num">{c.time} · {c.model} · {c.tokens.toLocaleString()} Token</div></div><span className="val num" style={{ fontSize: 13 }}>{yuan(c.cost)} 元</span></div>
            ))}
          </div>
        </div>
      </section>

      <Sheet open={!!form} onClose={() => setForm(null)} title="额度与费用" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveSettings}>保存</button>}>
        {form && <div className="group">
          <div className="field"><label htmlFor="inDefTokens">默认每日额度</label><input id="inDefTokens" type="number" inputMode="numeric" value={form.defaultDailyTokens} onChange={(e) => setForm({ ...form, defaultDailyTokens: e.target.value })} /><span className="unit">Token</span></div>
          <div className="field"><label htmlFor="inCostCap">每日费用上限</label><input id="inCostCap" type="number" inputMode="decimal" step="1" value={form.globalDailyCostCap} onChange={(e) => setForm({ ...form, globalDailyCostCap: e.target.value })} /><span className="unit">元</span></div>
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
      <Sheet open={!!routeForm} onClose={() => setRouteForm(null)} title={routeForm ? `${PURPOSE[routeForm.purpose]} · 模型` : "用途路由"} right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveRoute}>保存</button>}>
        {routeForm && <div className="group">
          <div className="field"><label htmlFor="rtLabel">显示名</label><input id="rtLabel" type="text" placeholder="留空用模型名" value={routeForm.label} onChange={(e) => setRouteForm({ ...routeForm, label: e.target.value })} /></div>
          <div className="field"><label htmlFor="rtProvider">供应商</label><select id="rtProvider" value={routeForm.providerId} onChange={(e) => setRouteForm({ ...routeForm, providerId: e.target.value })}>{routeProviders(routeForm.purpose).length === 0 && <option value="">{routeForm.purpose === "asr" ? "请先新增供应商" : "还没有 OpenAI 兼容的供应商"}</option>}{routeProviders(routeForm.purpose).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="field"><label htmlFor="rtModel">模型</label><input id="rtModel" type="text" value={routeForm.model} onChange={(e) => setRouteForm({ ...routeForm, model: e.target.value })} /></div>
          {routeForm.purpose === "image"
            ? <div className="field"><label htmlFor="rtInPrice">每张</label><input id="rtInPrice" type="number" inputMode="decimal" step="0.1" value={routeForm.inputPrice} onChange={(e) => setRouteForm({ ...routeForm, inputPrice: e.target.value })} /><span className="unit">元/张</span></div>
            : routeForm.purpose === "asr"
            ? <div className="field"><label htmlFor="rtInPrice">每小时</label><input id="rtInPrice" type="number" inputMode="decimal" step="0.1" value={routeForm.inputPrice} onChange={(e) => setRouteForm({ ...routeForm, inputPrice: e.target.value, outputPrice: "0" })} /><span className="unit">元/小时</span></div>
            : <>
              <div className="field"><label htmlFor="rtInPrice">输入单价</label><input id="rtInPrice" type="number" inputMode="decimal" step="0.1" value={routeForm.inputPrice} onChange={(e) => setRouteForm({ ...routeForm, inputPrice: e.target.value })} /><span className="unit">元/百万</span></div>
              <div className="field"><label htmlFor="rtOutPrice">输出单价</label><input id="rtOutPrice" type="number" inputMode="decimal" step="0.1" value={routeForm.outputPrice} onChange={(e) => setRouteForm({ ...routeForm, outputPrice: e.target.value })} /><span className="unit">元/百万</span></div>
            </>}
          <div className="field"><label htmlFor="rtSort">排序</label><input id="rtSort" type="number" inputMode="numeric" value={routeForm.sort} onChange={(e) => setRouteForm({ ...routeForm, sort: e.target.value })} /><span className="unit">小的在前</span></div>
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
      <Sheet open={!!provForm} onClose={() => setProvForm(null)} title="模型供应商" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveProvider}>保存</button>}>
        {provForm && <div className="group">
          <div className="field"><label htmlFor="pvName">名称</label><input id="pvName" type="text" placeholder="如：通义千问 DashScope" value={provForm.name} onChange={(e) => setProvForm({ ...provForm, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvKind">接口类型</label><select id="pvKind" value={provForm.kind} onChange={(e) => setProvForm({ ...provForm, kind: e.target.value as ProvForm["kind"] })}><option value="openai">OpenAI 兼容</option><option value="volc_asr">豆包语音</option></select></div>
          <div className="field"><label htmlFor="pvUrl">接口地址</label><input id="pvUrl" type="text" placeholder="https://.../v1" value={provForm.baseUrl} onChange={(e) => setProvForm({ ...provForm, baseUrl: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvKey">API Key</label><input id="pvKey" type="text" placeholder={provForm.id ? "留空表示不改" : "sk-..."} value={provForm.apiKey} onChange={(e) => setProvForm({ ...provForm, apiKey: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvModels">模型列表</label><input id="pvModels" type="text" placeholder="逗号分隔" value={provForm.models} onChange={(e) => setProvForm({ ...provForm, models: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvEnabled">启用</label><input id="pvEnabled" type="checkbox" className="switch" style={{ marginLeft: "auto" }} checked={provForm.enabled} onChange={(e) => setProvForm({ ...provForm, enabled: e.target.checked })} /></div>
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
    </div>
  );
}
