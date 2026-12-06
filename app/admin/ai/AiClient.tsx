"use client";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { PURPOSE_LABEL } from "@/lib/purposes";

type Provider = { id: number; name: string; kind: "openai" | "volc_asr"; baseUrl: string; keyLast4: string; models: string[]; enabled: boolean };
type Route = { id: number; purpose: string; providerId: number; providerName: string; model: string; label: string; isDefault: boolean; sort: number; inputPrice: number; outputPrice: number };
type Call = { time: string; username: string; appCode: string; purpose: string; model: string; tokens: number; cost: number; status: string };
type Settings = { defaultDailyTokens: number; globalDailyCostCap: number; webSearchEnabled: boolean; webSearchConfigured: boolean; costToday: number };
type ProvForm = { name: string; kind: "openai" | "volc_asr"; baseUrl: string; apiKey: string; models: string; enabled: boolean };
type RemoteModel = { id: string; ownedBy: string; endpoints: string[]; purposes: string[] };
type PickerState = { purpose: string; providerId: number; selected: Set<string>; scope: "matched" | "all"; custom: string };
type OfficialPrice = { input: number | null; output: number | null; currency: "CNY" | "USD"; unit: "token" | "image"; url: string; source: string; note?: string };

const KIND_LABEL = { openai: "OpenAI 兼容", volc_asr: "豆包语音" };
const PURPOSE = PURPOSE_LABEL;
const ORDER = ["vision", "text", "image", "embedding", "rerank", "asr"];

type RouteForm = { id: number | null; purpose: string; providerId: string; model: string; label: string; inputPrice: string; outputPrice: string; sort: string };
const chev = <svg className="chev" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M1 1l5 5-5 5" /></svg>;
const yuan = (n: number) => (n === 0 ? "0.00" : n < 0.01 ? n.toFixed(4) : n.toFixed(2));

export function AiClient() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [calls, setCalls] = useState<{ summary: { count: number; tokens: number; cost: number }; calls: Call[] } | null>(null);
  const [form, setForm] = useState<{ defaultDailyTokens: string; globalDailyCostCap: string } | null>(null);
  const [routeForm, setRouteForm] = useState<RouteForm | null>(null);
  const [provForm, setProvForm] = useState<{ id: number | null } & ProvForm | null>(null);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [remoteCache, setRemoteCache] = useState<Record<number, RemoteModel[]>>({});
  const [official, setOfficial] = useState<Record<string, OfficialPrice>>({});
  const [perm, setPerm] = useState<{ models: { model: string; label: string }[]; allowed: string[] } | null>(null);
  const [permSaved, setPermSaved] = useState(false);
  const [savingPerm, setSavingPerm] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [savingPicker, setSavingPicker] = useState(false);
  const [err, setErr] = useState("");

  async function load() {
    const [s, p, r, c, mp] = await Promise.all([fetch("/api/admin/settings"), fetch("/api/admin/providers"), fetch("/api/admin/routes"), fetch("/api/admin/calls"), fetch("/api/admin/model-perm")].map((x) => x.then((y) => y.json())));
    setSettings(s); setProviders(p.providers ?? []); setRoutes(r.routes ?? []); setCalls(c);
    if (mp?.models) setPerm({ models: mp.models, allowed: mp.allowed ?? [] });
  }
  useEffect(() => {
    void load();
    // 官网价异步加载，不阻塞路由列表首屏
    fetch("/api/admin/routes/prices").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.prices) setOfficial(d.prices); }).catch(() => {});
  }, []);

  async function saveSettings() {
    if (!form) return;
    const r = await fetch("/api/admin/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ defaultDailyTokens: Number(form.defaultDailyTokens), globalDailyCostCap: Number(form.globalDailyCostCap) }) });
    if (!r.ok) { setErr("保存失败"); return; }
    setForm(null); await load();
  }

  async function toggleWebSearch(enabled: boolean) {
    setSettings((s) => (s ? { ...s, webSearchEnabled: enabled } : s));
    const r = await fetch("/api/admin/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ webSearchEnabled: enabled }) });
    if (!r.ok) await load();
  }

  function togglePerm(model: string) {
    setPerm((cur) => (cur ? { ...cur, allowed: cur.allowed.includes(model) ? cur.allowed.filter((x) => x !== model) : [...cur.allowed, model] } : cur));
  }

  async function savePerm() {
    if (!perm) return;
    setSavingPerm(true); setErr("");
    const r = await fetch("/api/admin/model-perm", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ allowed: perm.allowed }) });
    setSavingPerm(false);
    if (!r.ok) { setErr("保存失败"); return; }
    setPermSaved(true); setTimeout(() => setPermSaved(false), 1600);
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
    setRouteForm(null); await load();
  }

  async function saveProvider() {
    if (!provForm) return;
    const body = { name: provForm.name, kind: provForm.kind, baseUrl: provForm.baseUrl, models: provForm.models.split(/[,，]/).map((m) => m.trim()).filter(Boolean), enabled: provForm.enabled, ...(provForm.apiKey ? { apiKey: provForm.apiKey } : {}) };
    const r = await fetch(provForm.id ? `/api/admin/providers/${provForm.id}` : "/api/admin/providers", { method: provForm.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(provForm.id ? "保存失败" : "新增失败"); return; }
    setProvForm(null); await load();
  }

  const routeProviders = (purpose: string) => (purpose === "asr" ? providers : providers.filter((p) => p.kind === "openai"));

  function openRoute(purpose: string, x?: Route) {
    const list = routeProviders(purpose);
    setErr("");
    setRouteForm({
      id: x?.id ?? null, purpose,
      providerId: x ? String(x.providerId) : list[0] ? String(list[0].id) : "",
      model: x?.model ?? "", label: x?.label ?? "",
      inputPrice: x ? String(x.inputPrice) : "0", outputPrice: x ? String(x.outputPrice) : "0", sort: String(x?.sort ?? 0),
    });
  }

  function openProvider(p?: Provider) {
    setErr("");
    setProvForm({ id: p?.id ?? null, name: p?.name ?? "", kind: p?.kind ?? "openai", baseUrl: p?.baseUrl ?? "", apiKey: "", models: p?.models.join(", ") ?? "", enabled: p?.enabled ?? true });
  }

  async function loadRemoteModels(providerId: number, force = false) {
    if (!force && remoteCache[providerId]) return remoteCache[providerId];
    setLoadingRemote(true);
    setErr("");
    try {
      const r = await fetch(`/api/admin/providers/${providerId}/models`);
      if (!r.ok) throw new Error("FETCH_FAILED");
      const data = (await r.json()) as { models: RemoteModel[] };
      setRemoteCache((prev) => ({ ...prev, [providerId]: data.models }));
      return data.models;
    } catch {
      const p = providers.find((x) => x.id === providerId);
      const fallback: RemoteModel[] = (p?.models ?? []).map((id) => ({ id, ownedBy: "", endpoints: [], purposes: [] }));
      setRemoteCache((prev) => ({ ...prev, [providerId]: fallback }));
      setErr("拉取远程列表失败，已显示本地缓存");
      return fallback;
    } finally {
      setLoadingRemote(false);
    }
  }

  async function openPicker(purpose: string) {
    const provs = routeProviders(purpose);
    if (!provs.length) { openRoute(purpose); return; }
    const existing = routes.filter((r) => r.purpose === purpose);
    const providerId = existing[0]?.providerId ?? provs[0]!.id;
    const selected = new Set(existing.filter((r) => r.providerId === providerId).map((r) => r.model));
    setErr("");
    setPicker({ purpose, providerId, selected, scope: "matched", custom: "" });
    const list = await loadRemoteModels(providerId);
    const hasMatched = list.some((m) => m.purposes.includes(purpose));
    if (!hasMatched) setPicker((cur) => (cur ? { ...cur, scope: "all" } : cur));
  }

  async function switchPickerProvider(providerId: number) {
    if (!picker) return;
    const selected = new Set(routes.filter((r) => r.purpose === picker.purpose && r.providerId === providerId).map((r) => r.model));
    setPicker({ ...picker, providerId, selected });
    const list = await loadRemoteModels(providerId);
    const hasMatched = list.some((m) => m.purposes.includes(picker.purpose));
    setPicker((cur) => (cur ? { ...cur, scope: hasMatched ? "matched" : "all" } : cur));
  }

  function toggleModel(id: string) {
    setPicker((cur) => {
      if (!cur) return cur;
      const next = new Set(cur.selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...cur, selected: next };
    });
  }

  function addCustomModel() {
    if (!picker) return;
    const id = picker.custom.trim();
    if (!id) return;
    const next = new Set(picker.selected);
    next.add(id);
    setPicker({ ...picker, selected: next, custom: "" });
  }

  async function savePicker() {
    if (!picker) return;
    setSavingPicker(true);
    setErr("");
    try {
      const r = await fetch("/api/admin/routes/sync", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ purpose: picker.purpose, providerId: picker.providerId, models: [...picker.selected] }),
      });
      if (!r.ok) { setErr("保存失败"); return; }
      setPicker(null);
      await load();
    } finally {
      setSavingPicker(false);
    }
  }

  const pickerRemote = picker ? (remoteCache[picker.providerId] ?? []) : [];
  const pickerMatched = picker ? pickerRemote.filter((m) => m.purposes.includes(picker.purpose)) : [];
  const pickerVisible = picker
    ? (() => {
        const base = picker.scope === "matched" && pickerMatched.length ? pickerMatched : pickerRemote;
        const ids = new Set(base.map((m) => m.id));
        const extras: RemoteModel[] = [...picker.selected].filter((id) => !ids.has(id)).map((id) => ({ id, ownedBy: "已选", endpoints: [], purposes: [picker.purpose] }));
        return [...base, ...extras];
      })()
    : [];

  return (
    <div className="stack">
      <div className="ai-grid">
        <section className="stack" style={{ gap: 16 }}>
          <div className="sec-h"><h2>用途路由</h2><span className="meta">按用途选择默认模型与开放列表</span></div>
          {ORDER.map((p) => {
            const list = routes.filter((r) => r.purpose === p);
            return (
              <div key={p} className="purpose-block">
                <div className="sec-h">
                  <h2 style={{ fontSize: 16 }}>{PURPOSE[p]}</h2>
                  <button type="button" className="link" onClick={() => void openPicker(p)}>选择模型</button>
                </div>
                {list.length === 0 ? (
                  <div className="group">
                    <button type="button" className="row" onClick={() => void openPicker(p)}>
                      <div className="body"><div className="sub">未配置模型</div></div>
                      <span className="val" style={{ color: "var(--tint)", fontSize: 14 }}>去选择</span>{chev}
                    </button>
                  </div>
                ) : (
                  <div className="rt-grid">
                    {list.map((r) => {
                      const op = official[r.model];
                      const isToken = p !== "image" && p !== "asr";
                      const unitLabel = p === "image" ? "元/张" : p === "asr" ? "元/小时" : op?.currency === "USD" ? "美元/百万" : "元/百万";
                      const inVal = op ? op.input : r.inputPrice > 0 ? r.inputPrice : null;
                      const outVal = op ? op.output : r.outputPrice > 0 ? r.outputPrice : null;
                      const fmt = (v: number | null) => (v == null ? "—" : yuan(v));
                      return (
                        <article key={r.id} className={`rt-card${r.isDefault ? " is-def" : ""}`}>
                          <div className="rt-head">
                            <button type="button" className="rt-name" onClick={() => void makeDefault(r.id)}>{r.label}</button>
                            <span className="rt-tag">默认</span>
                          </div>
                          <div className="rt-id num">{r.model}</div>
                          <div className="rt-prices">
                            <div><span className="k">{p === "image" ? "每张" : p === "asr" ? "每小时" : "输入"}</span><b className="num">{fmt(inVal)}</b><span className="u">{unitLabel}</span></div>
                            {isToken && outVal != null && <div><span className="k">输出</span><b className="num">{fmt(outVal)}</b><span className="u">{unitLabel}</span></div>}
                          </div>
                          {op?.note && <div className="rt-note">{op.note}</div>}
                          <div className="rt-foot">
                            <label className="rt-def"><input type="checkbox" className="switch" checked={r.isDefault} onChange={(e) => { if (e.target.checked) void makeDefault(r.id); }} />默认</label>
                            {op && <a className="rt-src" href={op.url} target="_blank" rel="noreferrer">{op.source}官网价</a>}
                            <button type="button" className="rt-edit" onClick={() => openRoute(p, r)}>编辑</button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <div className="stack">
          <section>
            <div className="sec-h"><h2>联网搜索</h2><span className="meta">{settings?.webSearchConfigured ? "内网搜索引擎已就绪" : "未配置搜索引擎"}</span></div>
            <div className="group">
              <div className="field">
                <label htmlFor="swWebSearch">文字模型默认开启</label>
                <input
                  id="swWebSearch"
                  type="checkbox"
                  className="switch"
                  style={{ marginLeft: "auto" }}
                  disabled={!settings?.webSearchConfigured}
                  checked={!!settings?.webSearchEnabled && !!settings?.webSearchConfigured}
                  onChange={(e) => void toggleWebSearch(e.target.checked)}
                />
              </div>
            </div>
          </section>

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
                  <div className="body"><div className="title">{p.name}{p.enabled ? "" : "（已停用）"}</div><div className="sub num">{KIND_LABEL[p.kind]} · Key ••••{p.keyLast4} · {p.models.length} 个模型</div></div>
                  <span className="val num" style={{ fontSize: 14 }}>••••{p.keyLast4}</span>{chev}
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="sec-h"><h2>模型权限</h2><span className="meta">文字 · 视觉</span></div>
            <div className="group perm-group">
              <div className="perm-role"><div className="perm-role-h"><b>管理员</b><span className="meta">全部模型</span></div></div>
              <div className="perm-role">
                <div className="perm-role-h"><b>普通用户</b><span className="meta">已选 {perm?.allowed.length ?? 0} 个</span></div>
                <div className="perm-chips">
                  {perm?.models.map((m) => {
                    const on = perm.allowed.includes(m.model);
                    return (
                      <label key={m.model} className={`perm-chip${on ? " on" : ""}`}>
                        <input type="checkbox" checked={on} onChange={() => togglePerm(m.model)} /><span className="tick" />{m.label || m.model}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="perm-foot">
                <button type="button" className="btn btn-fill btn-sm" disabled={savingPerm} onClick={() => void savePerm()}>{savingPerm ? "保存中" : "保存"}</button>
                <span className={`perm-saved${permSaved ? " show" : ""}`}>已保存</span>
              </div>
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

      <Sheet
        open={!!picker}
        onClose={() => setPicker(null)}
        title={picker ? `${PURPOSE[picker.purpose]} · 选择模型` : "选择模型"}
        right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} disabled={savingPicker} onClick={() => void savePicker()}>{savingPicker ? "保存中" : "保存"}</button>}
      >
        {picker && (
          <div className="stack" style={{ gap: 12 }}>
            {routeProviders(picker.purpose).length > 1 && (
              <div className="group">
                <div className="field">
                  <label htmlFor="pkProv">供应商</label>
                  <select id="pkProv" value={picker.providerId} onChange={(e) => void switchPickerProvider(Number(e.target.value))}>
                    {routeProviders(picker.purpose).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div className="picker-bar">
              <div className="seg picker-seg">
                <button type="button" className={picker.scope === "matched" ? "on" : ""} onClick={() => setPicker({ ...picker, scope: "matched" })}>
                  本类型 ({pickerMatched.length})
                </button>
                <button type="button" className={picker.scope === "all" ? "on" : ""} onClick={() => setPicker({ ...picker, scope: "all" })}>
                  全部 ({pickerRemote.length})
                </button>
              </div>
              <div className="picker-ops">
                <button type="button" className="text-btn" onClick={() => setPicker({ ...picker, selected: new Set([...picker.selected, ...pickerVisible.map((m) => m.id)]) })}>全选</button>
                <button type="button" className="text-btn" onClick={() => setPicker({ ...picker, selected: new Set() })}>清空</button>
                <button type="button" className="text-btn" disabled={loadingRemote} onClick={() => void loadRemoteModels(picker.providerId, true)}>{loadingRemote ? "同步中" : "刷新"}</button>
              </div>
            </div>

            <div className="group picker-list">
              {loadingRemote && pickerRemote.length === 0 && <div className="empty-box">正在从供应商拉取模型…</div>}
              {!loadingRemote && pickerVisible.length === 0 && <div className="empty-box">当前分类没有匹配的模型</div>}
              {pickerVisible.map((m) => {
                const checked = picker.selected.has(m.id);
                return (
                  <label key={m.id} className="row picker-row">
                    <input type="checkbox" className="picker-check" checked={checked} onChange={() => toggleModel(m.id)} />
                    <div className="body">
                      <div className="title num">{m.id}</div>
                      {m.ownedBy && <div className="sub">{m.ownedBy}</div>}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="group">
              <div className="field">
                <input
                  type="text"
                  placeholder="手动输入模型 ID"
                  value={picker.custom}
                  onChange={(e) => setPicker({ ...picker, custom: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomModel(); } }}
                />
                <button type="button" className="text-btn" style={{ flex: "none" }} onClick={addCustomModel}>加入</button>
              </div>
            </div>
            {err && <div className="sheet-error">{err}</div>}
          </div>
        )}
      </Sheet>

      <Sheet open={!!form} onClose={() => setForm(null)} title="额度与费用" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveSettings}>保存</button>}>
        {form && <div className="group">
          <div className="field"><label htmlFor="inDefTokens">默认每日额度</label><input id="inDefTokens" type="number" inputMode="numeric" value={form.defaultDailyTokens} onChange={(e) => setForm({ ...form, defaultDailyTokens: e.target.value })} /><span className="unit">Token</span></div>
          <div className="field"><label htmlFor="inCostCap">每日费用上限</label><input id="inCostCap" type="number" inputMode="decimal" step="1" value={form.globalDailyCostCap} onChange={(e) => setForm({ ...form, globalDailyCostCap: e.target.value })} /><span className="unit">元</span></div>
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>

      <Sheet open={!!routeForm} onClose={() => setRouteForm(null)} title={routeForm ? `${PURPOSE[routeForm.purpose]} · 模型设置` : "模型设置"} right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveRoute}>保存</button>}>
        {routeForm && <div className="stack" style={{ gap: 12 }}>
          <div className="group">
            <div className="field"><label htmlFor="rtLabel">显示名</label><input id="rtLabel" type="text" placeholder="留空用模型名" value={routeForm.label} onChange={(e) => setRouteForm({ ...routeForm, label: e.target.value })} /></div>
            <div className="field"><label htmlFor="rtProvider">供应商</label><select id="rtProvider" value={routeForm.providerId} onChange={(e) => setRouteForm({ ...routeForm, providerId: e.target.value })}>{routeProviders(routeForm.purpose).length === 0 && <option value="">请先新增供应商</option>}{routeProviders(routeForm.purpose).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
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
          </div>
          {routeForm.id && (
            <div className="group">
              <button type="button" className="row" onClick={() => void removeRoute(routeForm.id!)}>
                <div className="body"><div className="title" style={{ color: "var(--red)", textAlign: "center" }}>从本用途移除</div></div>
              </button>
            </div>
          )}
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>

      <Sheet open={!!provForm} onClose={() => setProvForm(null)} title="模型供应商" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveProvider}>保存</button>}>
        {provForm && <div className="group">
          <div className="field"><label htmlFor="pvName">名称</label><input id="pvName" type="text" placeholder="如：new-api" value={provForm.name} onChange={(e) => setProvForm({ ...provForm, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvKind">接口类型</label><select id="pvKind" value={provForm.kind} onChange={(e) => setProvForm({ ...provForm, kind: e.target.value as ProvForm["kind"] })}><option value="openai">OpenAI 兼容</option><option value="volc_asr">豆包语音</option></select></div>
          <div className="field"><label htmlFor="pvUrl">接口地址</label><input id="pvUrl" type="text" placeholder="http://new-api:3000/v1" value={provForm.baseUrl} onChange={(e) => setProvForm({ ...provForm, baseUrl: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvKey">API Key</label><input id="pvKey" type="text" placeholder={provForm.id ? "留空表示不改" : "sk-..."} value={provForm.apiKey} onChange={(e) => setProvForm({ ...provForm, apiKey: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvModels">模型列表</label><input id="pvModels" type="text" placeholder="逗号分隔" value={provForm.models} onChange={(e) => setProvForm({ ...provForm, models: e.target.value })} /></div>
          <div className="field"><label htmlFor="pvEnabled">启用</label><input id="pvEnabled" type="checkbox" className="switch" style={{ marginLeft: "auto" }} checked={provForm.enabled} onChange={(e) => setProvForm({ ...provForm, enabled: e.target.checked })} /></div>
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
    </div>
  );
}
