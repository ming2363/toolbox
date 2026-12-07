"use client";
import { useCallback, useEffect, useState } from "react";

type Ev = { id: number; app: string; userId: number | null; nickname: string | null; name: string; path: string; label: string | null; props: { href?: string } | null; createdAt: string };
type Resp = { total: number; page: number; pageSize: number; events: Ev[] };

const NAMES: Record<string, string> = { toolbox: "百宝箱", health: "健康小助手", fate: "知命" };
const name = (c: string) => NAMES[c] ?? c;
const fmt = (s: string) => new Date(s).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function EventsClient() {
  const [app, setApp] = useState("");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Resp | null>(null);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ page: String(page) });
    if (app) sp.set("app", app);
    if (type) sp.set("name", type);
    if (q.trim()) sp.set("q", q.trim());
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    const r = await fetch(`/api/admin/analytics/events?${sp}`);
    if (r.ok) setData(await r.json());
  }, [app, type, q, from, to, page]);
  useEffect(() => { void load(); }, [load]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const reset = (fn: () => void) => { fn(); setPage(1); };

  return (
    <div className="stack">
      <div className="toolbar">
        <select className="input an-filter" value={app} onChange={(e) => reset(() => setApp(e.target.value))} aria-label="应用">
          <option value="">全部应用</option>
          <option value="toolbox">百宝箱</option>
          <option value="health">健康小助手</option>
          <option value="fate">知命</option>
        </select>
        <select className="input an-filter" value={type} onChange={(e) => reset(() => setType(e.target.value))} aria-label="类型">
          <option value="">全部类型</option>
          <option value="page_view">页面浏览</option>
          <option value="click">点击</option>
        </select>
        <input className="input an-filter" type="date" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} aria-label="开始日期" />
        <input className="input an-filter" type="date" value={to} onChange={(e) => reset(() => setTo(e.target.value))} aria-label="结束日期" />
        <div className="search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" strokeLinecap="round" /></svg>
          <input className="input" placeholder="搜路径或内容" value={q} onChange={(e) => reset(() => setQ(e.target.value))} />
        </div>
      </div>

      <div className="group">
        <div className="an-table-wrap">
          <table className="c-table">
            <thead><tr><th>时间</th><th>应用</th><th>用户</th><th>类型</th><th>路径</th><th>内容</th></tr></thead>
            <tbody>
              {(data?.events ?? []).map((e) => (
                <tr key={e.id}>
                  <td className="num">{fmt(e.createdAt)}</td>
                  <td>{name(e.app)}</td>
                  <td>{e.nickname ?? "匿名"}</td>
                  <td>{e.name === "page_view" ? "浏览" : "点击"}</td>
                  <td className="an-path">{e.path}</td>
                  <td className="an-label">{e.label}{e.props?.href ? <span className="code-tag">{e.props.href}</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="an-cards">
          {(data?.events ?? []).map((e) => (
            <div key={e.id} className="an-card">
              <div className="top"><b>{e.name === "page_view" ? "浏览" : "点击"} · {name(e.app)}</b><time className="num">{fmt(e.createdAt)}</time></div>
              <div className="mid">{e.label || e.path}</div>
              <div className="sub">{e.nickname ?? "匿名"} · {e.path}{e.props?.href ? ` → ${e.props.href}` : ""}</div>
            </div>
          ))}
        </div>
        {data && data.events.length === 0 && <div className="empty-box">没有符合条件的埋点</div>}
      </div>

      <div className="an-pager">
        <button type="button" className="btn btn-gray btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
        <span className="num">{data ? `${data.total} 条 · ${page}/${pages} 页` : "加载中…"}</span>
        <button type="button" className="btn btn-gray btn-sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>下一页</button>
      </div>
    </div>
  );
}
