"use client";
import { useEffect, useState } from "react";

type Widget = { title: string; link: string; empty?: string; items: Array<{ label: string; value: number | string; unit?: string; target?: number }> };

// 浏览器同域请求子应用卡片接口，3 秒超时，失败只隐藏本卡片；标题取接口返回的 title
export function AppWidget({ path }: { path: string }) {
  const [w, setW] = useState<Widget | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    fetch(path, { signal: ctrl.signal, credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then(setW).catch(() => setW(null)).finally(() => clearTimeout(t));
    return () => ctrl.abort();
  }, [path]);
  if (!w) return null;
  return (
    <section>
      <div className="sec-h"><h2>{w.title}</h2><a className="link" href={w.link}>打开</a></div>
      <a className="group hc-card" href={w.link}>
        {w.items.length === 0 && <div className="hc-empty"><span>{w.empty ?? "今天还没有数据"}</span><span className="link">打开</span></div>}
        {w.items.map((i) => (
          <div key={i.label} className="hc-stat">
            <div className="muted" style={{ fontSize: 13 }}>{i.label}</div>
            <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{typeof i.value === "number" ? i.value.toLocaleString() : i.value}{i.unit && <small className="muted" style={{ fontSize: 13 }}> {i.unit}</small>}</div>
            {i.target != null && typeof i.value === "number" && <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.min(100, (i.value / i.target) * 100)}%`, background: "var(--brand)" }} /></div>}
          </div>
        ))}
      </a>
    </section>
  );
}
