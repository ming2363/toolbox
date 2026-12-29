// 仿真扑克牌面：数字牌按真牌排花色，J/Q/K 是上下对称的人像
import { rankLabel, rankOf, suitOf } from "@/lib/zjh/cards";

export const SUIT_PATHS = [
  "M12 2C9 6.6 3.4 9.6 3.4 14.2a4.4 4.4 0 0 0 7.5 3.1c-.2 1.9-.9 3.4-2.4 4.7h7c-1.5-1.3-2.2-2.8-2.4-4.7a4.4 4.4 0 0 0 7.5-3.1C20.6 9.6 15 6.6 12 2z",
  "M12 21.5C6.8 17 2.3 13.2 2.3 8.5A5 5 0 0 1 12 6.2a5 5 0 0 1 9.7 2.3c0 4.7-4.5 8.5-9.7 13z",
  "M12 2.1a4.7 4.7 0 0 1 3.9 7.3 4.7 4.7 0 1 1-2.8 7.6c.2 2 .9 3.6 2.6 5H8.3c1.7-1.4 2.4-3 2.6-5a4.7 4.7 0 1 1-2.8-7.6A4.7 4.7 0 0 1 12 2.1z",
  "M12 1.8 19.8 12 12 22.2 4.2 12z",
];
const INK = ["#17181C", "#C8161F"];
const L = 31, C = 50, R = 69;
// 每个花色的横纵位置，下半部分自动倒置
const PIPS: Record<number, [number, number][]> = {
  2: [[C, 27], [C, 115]], 3: [[C, 27], [C, 71], [C, 115]], 4: [[L, 27], [R, 27], [L, 115], [R, 115]], 5: [[L, 27], [R, 27], [C, 71], [L, 115], [R, 115]],
  6: [[L, 27], [R, 27], [L, 71], [R, 71], [L, 115], [R, 115]], 7: [[L, 27], [R, 27], [C, 49], [L, 71], [R, 71], [L, 115], [R, 115]],
  8: [[L, 27], [R, 27], [C, 49], [L, 71], [R, 71], [C, 93], [L, 115], [R, 115]], 9: [[L, 27], [R, 27], [L, 56], [R, 56], [C, 71], [L, 86], [R, 86], [L, 115], [R, 115]],
  10: [[L, 27], [R, 27], [C, 41], [L, 56], [R, 56], [L, 86], [R, 86], [C, 101], [L, 115], [R, 115]],
};
const Pip = ({ s, x, y, z, flip }: { s: number; x: number; y: number; z: number; flip?: boolean }) => (
  <path d={SUIT_PATHS[s]} transform={`translate(${x} ${y}) ${flip ? "rotate(180)" : ""} scale(${z / 24}) translate(-12 -12)`} />
);

function Court({ r, s }: { r: number; s: number }) {
  const red = s % 2 === 1, robe = red ? "#C8161F" : "#1D3F86", trim = red ? "#1D3F86" : "#C8161F", hair = r === 13 ? "#8A5A2B" : r === 12 ? "#3A2118" : "#A8702F";
  const half = (
    <>
      <path d="M24 71V63C26 54 38 50 50 50s24 4 26 13v8z" fill={robe} />
      <path d="M41 51 50 71l9-20z" fill="#F4C542" /><path d="M45 51l5 11 5-11z" fill="#fff" />
      <path d="M28 71c0-6 3-11 8-14l5 14zM72 71c0-6-3-11-8-14l-5 14z" fill={trim} />
      <path d="M30 66h8M62 66h8M31 61h6M63 61h6" stroke="#F4C542" strokeWidth="1.6" />
      {r === 12 ? <path d="M37 50C33 34 38 25 50 25s17 9 13 25c-3 3-23 3-26 0z" fill={hair} /> : <path d="M38 47C35 32 40 26 50 26s15 6 12 21z" fill={hair} />}
      <path d="M41 36c0-7 18-7 18 0 0 9-3 16-9 16s-9-7-9-16z" fill="#FBE3CB" stroke="#5B3A22" strokeWidth=".8" />
      {r === 13 && <path d="M41 41c2 3 4 4 9 4s7-1 9-4c1 9-3 16-9 16s-10-7-9-16z" fill={hair} />}
      {r === 11 && <path d="M56 43c-2 2-10 2-12 0" stroke="#A8702F" strokeWidth="1.4" fill="none" />}
      <path d="M44.500 38h3.500M52 38h3.500" stroke="#231815" strokeWidth="1.5" strokeLinecap="round" /><path d="M43.500 35.500h4.500M52 35.500h4.500" stroke="#231815" strokeWidth=".8" />
      <path d="M50 38.500l-1 4h2" stroke="#B57B55" strokeWidth=".8" fill="none" /><path d="M47.500 46h5" stroke="#C8161F" strokeWidth="1.500" strokeLinecap="round" />
      {r === 13 ? <path d="M36 30 33 15l8 6 4-9 5 7 5-7 4 9 8-6-3 15c-8-4-20-4-28 0z" fill="#F4C542" stroke="#8A5A10" strokeWidth=".9" />
        : r === 12 ? <path d="M38 28c0-6 3-9 5-13 2 3 4 4 7 0 3 4 5 3 7 0 2 4 5 7 5 13-7-4-17-4-24 0z" fill="#F4C542" stroke="#8A5A10" strokeWidth=".9" />
          : <><path d="M35 30c2-9 9-13 16-13 8 0 13 4 14 12-9-4-20-4-30 1z" fill={trim} stroke="#231815" strokeWidth=".7" /><path d="M62 20c6-5 10-3 12 1-5-1-8 1-11 5z" fill="#F4C542" stroke="#8A5A10" strokeWidth=".7" /></>}
      <g fill={INK[s % 2]}><Pip s={s} x={29} y={24} z={13} /></g>
    </>
  );
  return (
    <>
      <rect x="21" y="13" width="58" height="116" rx="2" fill="#FFF9E8" stroke={red ? "#C8161F" : "#1D3F86"} strokeWidth="1.2" />
      {half}<g transform="rotate(180 50 71)">{half}</g><path d="M24 71h52" stroke="#F4C542" strokeWidth="2" />
    </>
  );
}

export function RichFace({ card }: { card: number }) {
  const r = rankOf(card), s = suitOf(card), color = INK[s % 2]!, t = rankLabel(r);
  const index = <><text x="11" y="22" textAnchor="middle" fontSize={t === "10" ? 19 : 23} fontWeight="700" fontFamily='Georgia,"Times New Roman",serif' letterSpacing={t === "10" ? -2 : 0}>{t}</text><Pip s={s} x={11} y={33} z={15} /></>;
  return (
    <svg viewBox="0 0 100 142" fill={color} aria-hidden>
      {r === 14 ? <Pip s={s} x={50} y={71} z={50} /> : r > 10 ? <Court r={r} s={s} /> : PIPS[r]!.map(([x, y]) => <Pip key={`${x}-${y}`} s={s} x={x} y={y} z={r > 8 ? 19 : 22} flip={y > 71} />)}
      <g>{index}</g><g transform="rotate(180 50 71)">{index}</g>
    </svg>
  );
}
