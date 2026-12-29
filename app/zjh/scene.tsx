"use client";
import { memo, useMemo, type CSSProperties } from "react";
import { CHIPS } from "./fx";
import type { Layout } from "./seating";

/* 牌桌：深木框、皮扶手、铜线、绿呢面 */
export const TableTop = memo(function TableTop({ l, w, h }: { l: Layout; w: number; h: number }) {
  const { cx, rx, top, mid, bottom, rail } = l.table;
  const v = mid - top;
  const edge = (i: number) => l.wide
    ? `M${cx - rx + i} ${mid}A${rx - i} ${v - i} 0 0 1 ${cx + rx - i} ${mid}A${rx - i} ${bottom - mid} 0 0 1 ${cx - rx + i} ${mid}Z`
    : `M${cx - rx + i} ${bottom}V${mid}C${cx - rx + i} ${top + i + v * 0.18} ${cx - rx * 0.8} ${top + i} ${cx} ${top + i}S${cx + rx - i} ${top + i + v * 0.18} ${cx + rx - i} ${mid}V${bottom}Z`;
  const d = edge(0), r = rail, py = l.pot.y + l.pot.h * 0.4;
  return (
    <svg className="tabletop" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <defs>
        <radialGradient id="zfelt" gradientUnits="userSpaceOnUse" cx={cx} cy={py} r={Math.max(w, h) * 0.62}><stop offset="0" stopColor="#2F8F66" /><stop offset=".45" stopColor="#1B6A4A" /><stop offset="1" stopColor="#0A3324" /></radialGradient>
        <linearGradient id="zwood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8A5230" /><stop offset=".3" stopColor="#5A2F19" /><stop offset="1" stopColor="#331809" /></linearGradient>
        <linearGradient id="zlea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5B3226" /><stop offset="1" stopColor="#2A130E" /></linearGradient>
        <pattern id="znap" width="128" height="128" patternUnits="userSpaceOnUse"><image href="/zjh/felt.webp" width="128" height="128" /></pattern>
        <filter id="zb" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={r * 0.13} /></filter>
      </defs>
      <path d={d} fill="none" stroke="#000" strokeWidth={r * 1.35} opacity=".45" transform={`translate(0 ${r * 0.3})`} filter="url(#zb)" />
      <path d={d} fill="url(#zfelt)" /><path d={d} fill="url(#znap)" />
      <path d={edge(r * 0.62)} fill="none" stroke="#04150E" strokeWidth={r * 0.7} opacity=".5" filter="url(#zb)" />
      <path d={edge(r * 1.75)} fill="none" stroke="#E9C98A" strokeWidth="1.5" opacity=".38" />
      <path d={d} fill="none" stroke="url(#zwood)" strokeWidth={r} /><path d={d} fill="none" stroke="#E2B765" strokeWidth={r * 0.76} /><path d={d} fill="none" stroke="#1C0B07" strokeWidth={r * 0.7} />
      <path d={d} fill="none" stroke="url(#zlea)" strokeWidth={r * 0.64} /><path d={edge(-r * 0.08)} fill="none" stroke="#B98268" strokeWidth={r * 0.16} opacity=".55" filter="url(#zb)" />
      <path d={edge(r * 0.2)} fill="none" stroke="#C79A72" strokeWidth="1" strokeDasharray="5 4" opacity=".5" />
      <g transform={`translate(${cx} ${l.pot.y + l.pot.h * 0.42})`} fill="none" stroke="#E9C98A" opacity=".26"><ellipse rx={l.pot.w * 0.56} ry={l.pot.h * 0.5} strokeWidth="1.500" /><ellipse rx={l.pot.w * 0.52} ry={l.pot.h * 0.44} strokeWidth=".8" /></g>
    </svg>
  );
});

export const chipStyle = (i: number) => ({ "--c": CHIPS[i % CHIPS.length]![0], "--e": CHIPS[i % CHIPS.length]![1], "--m": CHIPS[i % CHIPS.length]![2] }) as CSSProperties;

// 底池里的筹码堆：位置固定，钱越多堆得越满
export const Pile = memo(function Pile({ pot, ante, w, h, size }: { pot: number; ante: number; w: number; h: number; size: number }) {
  const spots = useMemo(() => {
    let s = 20261229;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: 64 }, (_, i) => {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * (0.35 + 0.65 * Math.min(1, i / 40));
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: rnd() * 90, c: rnd(), i };
    });
  }, []);
  const x = pot / ante, count = Math.min(64, Math.round(4 + 7.5 * Math.log2(x + 1)));
  const rich = Math.min(1, Math.log10(x + 1) / 3);
  return (
    <div className="pile" aria-hidden>
      {spots.slice(0, count).map((p) => {
        const kind = p.c < rich * 0.35 ? (p.i % 2 ? 3 : 4) : p.c < 0.25 + rich * 0.5 ? 2 : p.c < 0.72 ? 1 : 0;
        const lift = (1 - Math.hypot(p.x, p.y)) * Math.min(size * 0.55, (count / 64) * size * 0.8) * (p.i / count);
        return <i key={p.i} className="chip" style={{ ...chipStyle(kind), left: w / 2 + p.x * (w / 2 - size / 2), top: h / 2 + p.y * (h / 2 - size * 0.4) - lift, "--s": `${size}px`, "--r": `${p.r}deg`, zIndex: Math.round((p.y + 1) * 20) + p.i } as CSSProperties}><b /></i>;
      })}
    </div>
  );
});
