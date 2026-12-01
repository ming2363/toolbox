"use client";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";

type App = { id: number; code: string; name: string; icon: string; entryUrl: string; widgetPath: string | null; description: string; sort: number; enabled: boolean; visibleRole: "all" | "admin"; hasSecret: boolean };
type Form = { id: number | null; code: string; name: string; entryUrl: string; widgetPath: string; sort: string; enabled: boolean; visibleRole: "all" | "admin"; description: string };

const chev = <svg className="chev" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M1 1l5 5-5 5" /></svg>;
const empty: Form = { id: null, code: "", name: "", entryUrl: "", widgetPath: "", sort: "10", enabled: true, visibleRole: "all", description: "" };
const of = (a: App): Form => ({ id: a.id, code: a.code, name: a.name, entryUrl: a.entryUrl, widgetPath: a.widgetPath ?? "", sort: String(a.sort), enabled: a.enabled, visibleRole: a.visibleRole, description: a.description });

// 标记移植自 prototype/v2/admin/apps.html：应用列表 + 编辑面板 + 凭证面板
export function AppsClient() {
  const [apps, setApps] = useState<App[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [secret, setSecret] = useState<{ code: string; secret: string; copied: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [confirmApp, setConfirmApp] = useState<App | null>(null);

  async function load() { const b = await (await fetch("/api/admin/apps")).json(); setApps([...(b.apps ?? [])].sort((a: App, c: App) => a.sort - c.sort)); }
  useEffect(() => { void load(); }, []);

  async function save() {
    if (!form) return;
    const body = { name: form.name, entryUrl: form.entryUrl, widgetPath: form.widgetPath.trim() || null, description: form.description.trim(), sort: Number(form.sort), enabled: form.enabled, visibleRole: form.visibleRole, ...(form.id ? {} : { code: form.code, icon: form.code }) };
    const r = await fetch(form.id ? `/api/admin/apps/${form.id}` : "/api/admin/apps", { method: form.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setErr("保存失败"); return; }
    setForm(null); await load();
  }
  async function resetSecret(a: App) {
    setConfirmApp(null);
    const b = await (await fetch(`/api/admin/apps/${a.id}/secret`, { method: "POST" })).json();
    setSecret({ code: a.code, secret: b.secret, copied: false });
    setForm(null);
  }
  async function copy() {
    if (!secret) return;
    await navigator.clipboard.writeText(secret.secret);
    setSecret({ ...secret, copied: true });
  }

  return (
    <section>
      <div className="sec-h"><h2>已登记应用</h2><span className="meta num">{apps.length} 个</span><button type="button" className="link" onClick={() => { setErr(""); setForm(empty); }}>登记应用</button></div>
      <div className="group">
        {apps.map((a) => (
          <div key={a.id} className="app-item">
            <button type="button" className="app-main" onClick={() => { setErr(""); setForm(of(a)); }}>
              <span className={`app-logo ${a.code === "health" ? "health" : a.code === "fate" ? "fate" : "custom"}`}>{a.name.charAt(0)}</span>
              <div className="app-info">
                <div className="top"><span className="name">{a.name}</span><span className="path">{a.entryUrl}</span><span className={`state${a.enabled ? "" : " off"}`}>{a.enabled ? "已启用" : "未启用"}</span></div>
                <div className="meta-line num">{a.visibleRole === "admin" ? "仅管理员" : "所有人"} · 排序 {a.sort} · {a.widgetPath ? `卡片：${a.widgetPath}` : "无摘要卡片"}</div>
              </div>
            </button>
            <div className="app-ops"><button type="button" className="btn btn-gray btn-sm" onClick={() => { setForm(null); setConfirmApp(a); }}>重置凭证</button><button type="button" className="icon-btn" aria-label="编辑" onClick={() => { setErr(""); setForm(of(a)); }}>{chev}</button></div>
          </div>
        ))}
      </div>

      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.id ? "编辑应用" : "登记应用"} right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={save}>保存</button>}>
        {form && <div className="group">
          {!form.id && <div className="field"><label htmlFor="apCode">标识</label><input id="apCode" type="text" placeholder="小写字母、数字、短横线" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>}
          <div className="field"><label htmlFor="apName">名称</label><input id="apName" type="text" placeholder="如：健康小助手" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="apDesc">描述</label><input id="apDesc" type="text" maxLength={64} placeholder="首页卡片上的一句话" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="field"><label htmlFor="apEntry">入口路径</label><input id="apEntry" type="text" placeholder="/health" value={form.entryUrl} onChange={(e) => setForm({ ...form, entryUrl: e.target.value })} /></div>
          <div className="field"><label htmlFor="apWidget">卡片接口路径</label><input id="apWidget" type="text" placeholder="/health/api/widget/today" value={form.widgetPath} onChange={(e) => setForm({ ...form, widgetPath: e.target.value })} /></div>
          <div className="field"><label htmlFor="apSort">排序</label><input id="apSort" type="number" inputMode="numeric" value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} /></div>
          <div className="field"><label htmlFor="apEnabled">启用</label><input id="apEnabled" type="checkbox" className="switch" style={{ marginLeft: "auto" }} checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /></div>
          <div className="field"><label>可见范围</label><div className="seg">{(["all", "admin"] as const).map((v) => <button key={v} type="button" className={form.visibleRole === v ? "on" : ""} onClick={() => setForm({ ...form, visibleRole: v })}>{v === "all" ? "所有人" : "仅管理员"}</button>)}</div></div>
        </div>}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
      <Sheet open={!!confirmApp} onClose={() => setConfirmApp(null)} title={`重置 ${confirmApp?.name ?? ""} 的凭证`} right={<button type="button" className="text-btn" style={{ color: "var(--brand)", fontWeight: 600 }} onClick={() => confirmApp && resetSecret(confirmApp)}>重置</button>}>
        {confirmApp && <div className="group"><div className="secret-box"><div>{confirmApp.name} · {confirmApp.code}</div></div></div>}
      </Sheet>
      <Sheet open={!!secret} onClose={() => setSecret(null)} title="应用凭证" left={<span />} right={<button type="button" className="text-btn" onClick={() => setSecret(null)}>完成</button>}>
        {secret && <div className="group"><div className="secret-box"><div className="secret-row"><span className="muted">X-App-Code</span><b className="proto-code">{secret.code}</b></div><div className="secret-row"><span className="muted">X-App-Secret</span></div><div className="secret-code">{secret.secret}</div><button type="button" className="btn btn-fill btn-block" onClick={copy}>{secret.copied ? "已复制" : "复制"}</button></div></div>}
      </Sheet>
    </section>
  );
}
