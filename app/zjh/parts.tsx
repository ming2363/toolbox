"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { rankLabel, rankOf, suitOf } from "@/lib/zjh/cards";
import { RichFace, SUIT_PATHS } from "./cardface";

export const Suit = ({ s }: { s: number }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={SUIT_PATHS[s]} /></svg>;

// rich：大尺寸时画成真牌的样子，小尺寸只留大号点数和花色
export function PlayingCard({ card, className = "", style, rich }: { card: number | null; className?: string; style?: CSSProperties; rich?: boolean }) {
  const red = card !== null && suitOf(card) % 2 === 1;
  return (
    <span className={`pc ${card !== null ? "is-up" : ""} ${className}`} style={style}>
      <span className="pc-in">
        <span className="pc-back" />
        <span className={`pc-face ${red ? "red" : ""}`}>
          {card !== null && (rich ? <RichFace card={card} /> : <><b>{rankLabel(rankOf(card))}</b><em><Suit s={suitOf(card)} /></em></>)}
        </span>
      </span>
    </span>
  );
}

// 圆形小头像，用在列表里
export function Avatar({ avatar, name, color, className = "" }: { avatar: string | null; name: string; color: string; className?: string }) {
  return (
    <span className={`av ${className}`} style={{ "--ac": color } as CSSProperties}>
      {avatar ? <img src={`/zjh/${avatar}.webp`} alt="" draggable={false} /> : <b>{name.slice(0, 1)}</b>}
    </span>
  );
}
// 半身像，坐在牌桌边
export function Bust({ avatar, name }: { avatar: string | null; name: string }) {
  return avatar ? <img className="bust" src={`/zjh/${avatar}.webp`} alt="" draggable={false} /> : <span className="bust me"><b>{name.slice(0, 1)}</b></span>;
}

const STATES = { blind: "闷牌", looked: "看牌", allin: "全下", folded: "弃牌", lost: "出局", won: "赢家" };
export type StateKey = keyof typeof STATES;
export const stateOf = (s: { looked: boolean; status: string }, won = false): StateKey => (won ? "won" : s.status === "active" ? (s.looked ? "looked" : "blind") : (s.status as StateKey));
export const StateMark = ({ k }: { k: StateKey }) => <span className={`mark k-${k}`}>{STATES[k]}</span>;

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
