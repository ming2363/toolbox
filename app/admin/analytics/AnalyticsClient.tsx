"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

type Summary = {
  days: number;
  apps: Array<{ app: string; pv: number; uv: number; clicks: number; pvToday: number; uvToday: number }>;
  daily: Array<{ date: string; app: string; pv: number; uv: number }>;
  pages: Array<{ app: string; path: string; title: string | null; pv: number }>;
  actions: Array<{ app: string; label: string; path: string; n: number }>;
};

const NAMES: Record<string, string> = { toolbox: "百宝箱", health: "健康小助手", fate: "知命" };
const COLORS = ["#007AFF", "#FF2D55", "#8E37D7", "#34C759", "#FF9500"];
const name = (c: string) => NAMES[c] ?? c;

// 每日 PV 趋势：按应用一条折线，日期取首尾与中间刻度
function Trend({ daily, days }: { daily: Summary["daily"]; days: number }) {
  const dates: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400e3);
    dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }
  const apps = [...new Set(daily.map((r) => r.app))];
  const series = apps.map((app) => dates.map((d) => daily.find((r) => r.date === d && r.app === app)?.pv ?? 0));
  const max = Math.max(1, ...series.flat());
  const W = 640, H = 170, L = 34, B = 24, T = 12;
  const x = (i: number) => L + (i * (W - L - 10)) / Math.max(1, dates.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  return (
    <div className="an-trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每日浏览量趋势">
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <line x1={L} x2={W - 10} y1={y(max * k)} y2={y(max * k)} stroke="rgba(0,0,0,.07)" strokeWidth="1" />
            <text x={L - 6} y={y(max * k) + 4} textAnchor="end" fontSize="10" fill="#8E8E93">{Math.round(max * k)}</text>
          </g>
        ))}
        {series.map((s, k) => (
          <polyline key={apps[k]} points={s.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={COLORS[k % COLORS.length]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {[0, Math.floor((dates.length - 1) / 2), dates.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle"} fontSize="10" fill="#8E8E93">{dates[i]!.slice(5)}</text>
        ))}
      </svg>
      <div className="an-legend">{apps.map((a, k) => <span key={a}><i style={{ background: COLORS[k % COLORS.length] }} />{name(a)}</span>)}</div>
    </div>
  );
}

export function AnalyticsClient() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Summary | null>(null);

  useEffect(() => {
    fetch(`/api/admin/analytics?days=${days}`).then((r) => r.json()).then(setData).catch(() => {});
  }, [days]);

  const tot = (data?.apps ?? []).reduce((a, r) => ({ pv: a.pv + r.pv, uv: a.uv + r.uv, clicks: a.clicks + r.clicks, pvToday: a.pvToday + r.pvToday, uvToday: a.uvToday + r.uvToday }), { pv: 0, uv: 0, clicks: 0, pvToday: 0, uvToday: 0 });

  return (
    <div className="stack">
      <div className="toolbar">
        <div className="seg an-days">
          {[7, 30].map((d) => <button key={d} type="button" className={days === d ? "on" : ""} onClick={() => setDays(d)}>近 {d} 天</button>)}
        </div>
        <Link href="/admin/analytics/events" className="btn btn-tinted btn-sm">埋点明细</Link>
      </div>

      <div className="group an-sum">
        <div className="sum-cell"><div className="k">今日浏览</div><div className="v num">{tot.pvToday}</div></div>
        <div className="sum-cell"><div className="k">今日活跃用户</div><div className="v num">{tot.uvToday}</div></div>
        <div className="sum-cell"><div className="k">近 {days} 天浏览</div><div className="v num">{tot.pv}</div></div>
        <div className="sum-cell"><div className="k">近 {days} 天点击</div><div className="v num">{tot.clicks}</div></div>
      </div>

      <section>
        <div className="sec-h"><h2>每日浏览趋势</h2></div>
        <div className="group" style={{ padding: "14px 12px 8px" }}>
          {data && data.daily.length > 0 ? <Trend daily={data.daily} days={days} /> : <div className="empty-box">暂无数据</div>}
        </div>
      </section>

      <section>
        <div className="sec-h"><h2>各应用</h2></div>
        <div className="group">
          {(data?.apps ?? []).map((a) => (
            <div key={a.app} className="row">
              <div className="body">
                <div className="title">{name(a.app)}</div>
                <div className="sub num">今日 {a.pvToday} 浏览 · {a.uvToday} 活跃</div>
              </div>
              <span className="val num">{a.pv} 浏览 · {a.uv} 人 · {a.clicks} 点击</span>
            </div>
          ))}
          {data && data.apps.length === 0 && <div className="empty-box">暂无数据</div>}
        </div>
      </section>

      <div className="an-cols">
        <section>
          <div className="sec-h"><h2>热门页面</h2><span className="meta">按浏览量</span></div>
          <div className="group">
            {(data?.pages ?? []).map((p) => (
              <div key={`${p.app}${p.path}`} className="row">
                <div className="body">
                  <div className="title">{p.title || p.path}</div>
                  <div className="sub">{name(p.app)} · {p.path}</div>
                </div>
                <span className="val num">{p.pv}</span>
              </div>
            ))}
            {data && data.pages.length === 0 && <div className="empty-box">暂无数据</div>}
          </div>
        </section>
        <section>
          <div className="sec-h"><h2>高频操作</h2><span className="meta">按点击量</span></div>
          <div className="group">
            {(data?.actions ?? []).map((a, i) => (
              <div key={i} className="row">
                <div className="body">
                  <div className="title">{a.label}</div>
                  <div className="sub">{name(a.app)} · {a.path}</div>
                </div>
                <span className="val num">{a.n}</span>
              </div>
            ))}
            {data && data.actions.length === 0 && <div className="empty-box">暂无数据</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
