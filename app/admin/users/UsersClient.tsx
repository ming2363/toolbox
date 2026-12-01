"use client";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/Sheet";

type Row = { id: number; username: string; nickname: string; role: "admin" | "user"; status: "active" | "disabled"; usedTokens: number; limit: number | null; dailyTokenLimit: number | null; created_at: string };
type Edit = { id: number; username: string; role: "admin" | "user"; enabled: boolean; limit: string; usedTokens: number; orig: { role: "admin" | "user"; enabled: boolean; limit: number | null } };

const chev = <svg className="chev" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M1 1l5 5-5 5" /></svg>;
// limit 是接口算出的生效值；管理员且无单独设置时为 null（不限）
const cap = (u: Row) => u.limit ?? 0;
const capText = (u: Row) => (u.role === "admin" && u.limit == null ? "不限" : cap(u).toLocaleString());
const over = (u: Row) => u.limit != null && u.usedTokens >= u.limit;
const overStyle = (u: Row): React.CSSProperties => (over(u) ? { color: "var(--red)" } : {});

// 标记移植自 prototype/v2/admin/users.html：搜索 + 电脑表格 + 手机分组列表 + 编辑面板
export function UsersClient({ meId }: { meId: number }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [err, setErr] = useState("");

  async function load(query = q) {
    const b = await (await fetch(`/api/admin/users?q=${encodeURIComponent(query)}`)).json();
    setRows(b.users ?? []);
  }
  // 输入后 300ms 防抖再搜索
  useEffect(() => {
    const t = setTimeout(() => void load(q), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q]);

  function open(u: Row) { setErr(""); setEdit({ id: u.id, username: u.username, role: u.role, enabled: u.status === "active", limit: u.dailyTokenLimit == null ? "" : String(u.dailyTokenLimit), usedTokens: u.usedTokens, orig: { role: u.role, enabled: u.status === "active", limit: u.dailyTokenLimit } }); }
  async function save() {
    if (!edit) return;
    // 只提交有变化的字段，避免把「跟随默认」固定成具体数值，也避免给自己改额度时误触发 CANNOT_CHANGE_SELF
    const body: Record<string, unknown> = {};
    const limit = edit.limit.trim() ? Number(edit.limit) : null;
    if (edit.role !== edit.orig.role) body.role = edit.role;
    if (edit.enabled !== edit.orig.enabled) body.status = edit.enabled ? "active" : "disabled";
    if (limit !== edit.orig.limit) body.dailyTokenLimit = limit;
    if (!Object.keys(body).length) { setEdit(null); return; }
    const r = await fetch(`/api/admin/users/${edit.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { const { code } = await r.json(); setErr(code === "CANNOT_CHANGE_SELF" ? "不能修改自己的角色或状态" : "保存失败"); return; }
    setEdit(null);
    await load();
  }

  return (
    <div className="stack">
      <div className="toolbar">
        <div className="search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg><input type="search" className="input" placeholder="搜索昵称或用户名" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="muted num" style={{ fontSize: 13 }}>共 {rows.length} 位用户</span>
      </div>
      <section className="group table-wrap">
        <table className="u-table">
          <thead><tr><th>用户</th><th>角色</th><th>状态</th><th>今日用量 / 上限</th><th>注册时间</th><th style={{ width: 32 }}></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="empty-box">无匹配用户</td></tr>}
            {rows.map((u) => (
              <tr key={u.id} onClick={() => open(u)}>
                <td><div className="u-cell"><span className="mono">{u.nickname.charAt(0)}</span><div><div className="name">{u.nickname}</div><div className="handle">@{u.username}</div></div></div></td>
                <td>{u.role === "admin" ? "管理员" : "普通用户"}</td>
                <td><span className={`status-dot${u.status === "active" ? "" : " off"}`}>{u.status === "active" ? "正常" : "已禁用"}</span></td>
                <td className="usage-cell num"><div className="top"><span style={overStyle(u)}>{u.usedTokens.toLocaleString()}</span><span className="muted">/ {capText(u)}</span></div><div className="bar"><i style={{ width: `${u.limit ? Math.min(100, Math.round((u.usedTokens / u.limit) * 100)) : 0}%`, background: "var(--brand)" }} /></div></td>
                <td className="num muted">{u.created_at.slice(0, 10)}</td>
                <td>{chev}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="group mobile-list">
        {rows.length === 0 && <div className="empty-box">无匹配用户</div>}
        {rows.map((u) => (
          <button key={u.id} type="button" className="row" onClick={() => open(u)}>
            <span className="mono">{u.nickname.charAt(0)}</span>
            <div className="body"><div className="title">{u.nickname}{u.role === "admin" ? " · 管理员" : ""}{u.status === "active" ? "" : " · 已禁用"}</div><div className="sub num">@{u.username} · 今日 <span style={overStyle(u)}>{u.usedTokens.toLocaleString()}</span> / {capText(u)} Token</div></div>
            {chev}
          </button>
        ))}
      </section>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title="用户设置" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={save}>保存</button>}>
        {edit && (
          <div className="group">
            <div className="field"><label>账号</label><input type="text" readOnly className="muted" value={`@${edit.username}`} /></div>
            <div className="field"><label>角色</label><div className="seg">{(["user", "admin"] as const).map((r) => <button key={r} type="button" className={edit.role === r ? "on" : ""} onClick={() => setEdit({ ...edit, role: r })}>{r === "user" ? "普通用户" : "管理员"}</button>)}</div></div>
            <div className="field"><label htmlFor="fEnabled">启用</label><input id="fEnabled" type="checkbox" className="switch" style={{ marginLeft: "auto" }} checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /></div>
            <div className="field"><label htmlFor="fLimit">每日上限</label><input id="fLimit" type="number" inputMode="numeric" placeholder="默认" value={edit.limit} onChange={(e) => setEdit({ ...edit, limit: e.target.value })} /><span className="unit">Token</span></div>
            <div className="field"><label>今日用量</label><input type="text" readOnly className="num muted" value={edit.usedTokens.toLocaleString()} /></div>
          </div>
        )}
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
    </div>
  );
}
