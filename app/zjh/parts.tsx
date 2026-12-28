"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { rankLabel, rankOf, suitOf } from "@/lib/zjh/cards";

const SUIT = [
  <path key="s" d="M12 2C9 6.6 3.4 9.6 3.4 14.2a4.4 4.4 0 0 0 7.5 3.1c-.2 1.9-.9 3.4-2.4 4.7h7c-1.5-1.3-2.2-2.8-2.4-4.7a4.4 4.4 0 0 0 7.5-3.1C20.6 9.6 15 6.6 12 2z" />,
  <path key="h" d="M12 21.5C6.8 17 2.3 13.2 2.3 8.5A5 5 0 0 1 12 6.2a5 5 0 0 1 9.7 2.3c0 4.7-4.5 8.5-9.7 13z" />,
  <g key="c"><circle cx="12" cy="6.8" r="4.7" /><circle cx="6.7" cy="13.6" r="4.7" /><circle cx="17.3" cy="13.6" r="4.7" /><path d="M11 12h2c0 4.6.8 7.6 2.7 10H8.3c1.9-2.4 2.7-5.4 2.7-10z" /></g>,
  <path key="d" d="M12 1.8 19.8 12 12 22.2 4.2 12z" />,
];
export const Suit = ({ s }: { s: number }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>{SUIT[s]}</svg>;

export function PlayingCard({ card, className = "", style }: { card: number | null; className?: string; style?: CSSProperties }) {
  const red = card !== null && suitOf(card) % 2 === 1;
  return (
    <span className={`pc ${card !== null ? "is-up" : ""} ${className}`} style={style}>
      <span className="pc-in">
        <span className="pc-back" />
        <span className={`pc-face ${red ? "red" : ""}`}>
          {card !== null && <><b>{rankLabel(rankOf(card))}</b><i><Suit s={suitOf(card)} /></i><em><Suit s={suitOf(card)} /></em></>}
        </span>
      </span>
    </span>
  );
}

export function Avatar({ avatar, name, color, className = "" }: { avatar: string | null; name: string; color: string; className?: string }) {
  return (
    <span className={`av ${className}`} style={{ "--ac": color } as CSSProperties}>
      {avatar ? <img src={`/zjh/${avatar}.webp`} alt="" draggable={false} /> : <b>{name.slice(0, 1)}</b>}
    </span>
  );
}

// 数字滚动
export function Num({ v }: { v: number }) {
  const [n, setN] = useState(v);
  const cur = useRef(v);
  useEffect(() => {
    const from = cur.current, t0 = performance.now();
    if (from === v) return;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 420);
      cur.current = Math.round(from + (v - from) * (1 - (1 - k) ** 3));
      setN(cur.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return <span className="num">{n.toLocaleString()}</span>;
}

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="zs-mask" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`zs ${wide ? "wide" : ""}`} role="dialog" aria-label={title}>
        <header><h2>{title}</h2><button className="z-ic" aria-label="关闭" onClick={onClose}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg></button></header>
        <div className="zs-body">{children}</div>
      </div>
    </div>
  );
}

const ICONS = {
  back: <path d="M15 5l-7 7 7 7" />,
  sound: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></>,
  mute: <><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 16.7v.1" /></>,
  log: <path d="M6 5h12M6 10h12M6 15h8M6 20h5" />,
  gear: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
};
export const Ic = ({ n }: { n: keyof typeof ICONS }) => <svg viewBox="0 0 24 24" aria-hidden>{ICONS[n]}</svg>;
