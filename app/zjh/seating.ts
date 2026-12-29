// 牌桌布局：给出每个座位的人物、铭牌、牌和说话气泡的位置。
// 气泡的地盘按座位事先分好，互相之间、和底池、和别人的座位都不重叠，所以同时说话也不会挡住谁
export type Box = { x: number; y: number; w: number; h: number };
export type SeatSpot = {
  seat: Box; // 人物加铭牌
  hand: { x: number; y: number }; // 看过牌后拿在手里的位置
  felt: { x: number; y: number; r: number }; // 闷牌时扣在桌面的位置和朝向
  bet: { x: number; y: number }; // 本局已下的数
  bubble: Box & { tail: "left" | "right" | "up" | "down"; at: number }; // at：小尾巴在边上的位置
  side: "left" | "top" | "right";
};
export type Layout = {
  k: number; wide: boolean; bw: number; bh: number; pw: number; ph: number; cw: number; font: number;
  spots: SeatSpot[]; pot: Box; table: { cx: number; rx: number; top: number; mid: number; bottom: number; rail: number };
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const SAY_LINES = 3;
// 台词长、气泡窄时把字缩小一点，保证三行放得下
export const sayFont = (text: string, w: number, font: number) => Math.max(10.5, Math.min(font, (w - 28) / Math.ceil((text.length + 1) / SAY_LINES)));

export function tableLayout(n: number, w: number, h: number, top: number, dock: number): Layout {
  const floor = h - dock, U = floor - top; // 可以摆座位的高度
  return w < U * 1.2 ? tall(n, w, h, top, floor, U) : wide(n, w, h, top, floor, U);
}

function sizes(k: number, wideMode: boolean) {
  const u = wideMode ? { bw: 104, bh: 114, pw: 116, ph: 42 } : { bw: 66, bh: 73, pw: 80, ph: 34 };
  const s = { bw: u.bw * k, bh: u.bh * k, pw: Math.max(68, u.pw * k), ph: Math.max(30, u.ph * k) };
  // 人物下沿被铭牌压住一截，看着像坐在桌边
  return { ...s, seatH: s.bh + s.ph * 0.72, cw: Math.max(19, (wideMode ? 32 : 23) * k) };
}
const bubbleH = (font: number) => Math.ceil(font * 1.32 * SAY_LINES + 13);

/* 竖屏：上边一排，两侧各一列；气泡和底池在中间一栏上下错开 */
function tall(n: number, w: number, h: number, top: number, floor: number, U: number): Layout {
  const k = clamp(Math.min(w / 390, U / 560), 0.8, 1.75);
  const { bw, bh, pw, ph, seatH, cw } = sizes(k, false);
  const t = [0, 1, 2, 1, 2, 3, 2, 3, 2][n]!, s = (n - t) / 2;
  const font = clamp(13 * k, 12.5, 18), bh3 = bubbleH(font), gap = 5;
  const sideX = 4 + pw / 2, L = 4 + pw + 5, inner = w - 2 * L, half = inner / 2 - 3;
  const T = top + 2;
  const topX = t === 1 ? [w / 2] : t === 2 ? [L + inner * 0.2, w - L - inner * 0.2] : [sideX + 6, w / 2, w - sideX - 6];
  const topY = T + seatH + gap;

  // 两侧座位均匀分布；上边坐三个人时，两侧要让到他们的气泡下面
  const from = t === 3 ? topY + bh3 + gap : t === 2 ? T + seatH * 0.62 : T + seatH * 0.5, to = floor - 4;
  const sideY = Array.from({ length: s }, (_, i) => from + ((to - from) * (i + 0.5)) / s - seatH / 2);

  // 中间一栏从上往下排：每排一对气泡，外加底池，挑让气泡离主人最近的插法
  const start = topY + (t ? bh3 + gap : 0);
  const potH = clamp(Math.min(U * 0.2, to - start - s * (bh3 + gap)), 74, 190);
  let best: { y: number[]; pot: number; cost: number } | null = null;
  for (let at = 0; at <= s; at++) {
    const items = [...sideY.map((y) => ({ h: bh3, want: y + 2 }))] as { h: number; want: number; pot?: boolean }[];
    const near = at === 0 ? (start + (sideY[0] ?? to) + seatH / 2) / 2 : at === s ? (sideY[s - 1]! + seatH + to) / 2 : (sideY[at - 1]! + sideY[at]! + seatH) / 2;
    items.splice(at, 0, { h: potH, want: s ? near - potH / 2 : start + (to - start - potH) * 0.4, pot: true });
    const y: number[] = [];
    items.forEach((it, i) => { y[i] = Math.max(it.want, i ? y[i - 1]! + items[i - 1]!.h + gap : start); });
    for (let i = items.length - 1, lim = to; i >= 0; i--) { y[i] = Math.min(y[i]!, lim - items[i]!.h); lim = y[i]! - gap; }
    const cost = items.reduce((c, it, i) => c + Math.abs(y[i]! - it.want) * (it.pot ? 0.35 : 1), 0) + Math.max(0, start - y[0]!) * 50;
    if (!best || cost < best.cost) best = { y: y.filter((_, i) => i !== at), pot: y[at]!, cost };
  }

  const spots: SeatSpot[] = [];
  const side = (i: number, right: boolean): SeatSpot => {
    const x = right ? w - sideX : sideX, y = sideY[i]!, by = best!.y[i]!, d = right ? -1 : 1;
    return {
      seat: { x: x - pw / 2, y, w: pw, h: seatH }, side: right ? "right" : "left",
      hand: { x: x + d * bw * 0.32, y: y + bh - ph * 0.28 - cw * 0.3 },
      felt: { x: x + d * (pw / 2 + cw * 1.45), y: y + seatH - cw * 0.8, r: d * 14 }, bet: { x: x + d * (pw / 2 + cw * 1.45), y: y + seatH - cw * 0.8 - cw },
      bubble: { x: right ? w - L - half : L, y: by, w: half, h: bh3, tail: right ? "right" : "left", at: clamp(y + bh * 0.5 - by, 12, bh3 - 12) },
    };
  };
  for (let i = s - 1; i >= 0; i--) spots.push(side(i, false));
  topX.forEach((x, i) => {
    const bx = t === 1 ? { x: w / 2 - Math.min(inner, 230 * k) / 2, w: Math.min(inner, 230 * k) } : t === 2 ? { x: i ? w - L - half : L, w: half } : { x: 4 + ((w - 8) * i) / 3 + 2, w: (w - 8) / 3 - 4 };
    // 坐两个人时牌往中间收，给两侧第一排的牌让位
    const fx = t === 2 ? w / 2 + (i ? 1 : -1) * Math.max(cw * 1.75, inner * 0.17) : x;
    spots.push({
      seat: { x: x - pw / 2, y: T, w: pw, h: seatH }, side: "top",
      hand: { x: x + bw * 0.28, y: T + bh - ph * 0.28 - cw * 0.3 }, felt: { x: fx, y: topY + cw * 1.3, r: t > 1 ? (i - (t - 1) / 2) * -8 : 0 }, bet: { x: t === 2 ? w / 2 + (i ? 1 : -1) * cw * 1.2 : fx, y: topY + cw * 2.35 },
      bubble: { ...bx, y: topY, h: bh3, tail: "up", at: clamp(x - bx.x, 14, bx.w - 14) },
    });
  });
  for (let i = 0; i < s; i++) spots.push(side(i, true));

  const rail = 30 * k;
  return { k, wide: false, bw, bh, pw, ph, cw, font, spots,
    pot: { x: L + cw * 2.6, y: best!.pot, w: inner - cw * 5.2, h: potH },
    table: { cx: w / 2, rx: w / 2 - sideX * 0.72, top: T + seatH - ph / 2, mid: T + seatH + Math.min(150 * k, U * 0.3), bottom: h + 90, rail } };
}

/* 横屏：对手沿远端弧线坐开，每人一栏，气泡在头顶自己那一栏里 */
function wide(n: number, w: number, h: number, top: number, floor: number, U: number): Layout {
  const col = Math.min((w - 16) / n, 250);
  const k = clamp(Math.min(col / 124, U / 455), 0.5, 1.6);
  const { bw, bh, pw, ph, seatH, cw } = sizes(k, true);
  const font = clamp(14.5 * k, 12.5, 18), bh3 = bubbleH(font);
  const span = col * n, R = Math.max(span / 2, Math.min(w * 0.43, U * 0.95));
  const first = top + bh3 + 8;
  const D = Math.min(U * 0.5, floor - seatH - 8 - first);
  const cx = w / 2, bubbleW = Math.min(col - 6, 230);
  const drop = (x: number) => D * (1 - Math.sqrt(Math.max(0, 1 - (x / R) ** 2)));
  const lo = drop(col * (n % 2 ? 0 : 0.5));
  const rowY = first + seatH - ph / 2 - lo; // 桌沿最远点
  const spots = Array.from({ length: n }, (_, i): SeatSpot => {
    const dx = (i - (n - 1) / 2) * col, x = cx + dx, y = first + drop(dx) - lo;
    // 牌放在铭牌前方；最边上的座位下面没地方时放到靠桌心的一侧
    const below = y + seatH + cw * 2.6 <= floor, d = -Math.sign(dx);
    const fx = below ? x - dx * 0.07 : x + d * (pw / 2 + cw * 1.5), fy = below ? y + seatH + cw * 1.15 : y + seatH - cw * 0.9;
    return {
      seat: { x: x - pw / 2, y, w: pw, h: seatH }, side: dx < -col * 0.6 ? "left" : dx > col * 0.6 ? "right" : "top",
      hand: { x: x + (d || 1) * bw * 0.27, y: y + bh - ph * 0.28 - cw * 0.34 },
      felt: { x: fx, y: fy, r: clamp((-dx / R) * 24, -24, 24) }, bet: { x: fx, y: below ? fy + cw * 1.05 : fy - cw * 1.05 },
      bubble: { x: x - bubbleW / 2, y: y - bh3 - 6, w: bubbleW, h: bh3, tail: "down", at: bubbleW / 2 },
    };
  });
  const potTop = Math.max(...spots.filter((s) => Math.abs(s.seat.x + pw / 2 - cx) < 90 * k + pw / 2).map((s) => s.seat.y + seatH + cw * 2.7), first);
  const potH = clamp(120 * k, 64, 170), potW = clamp(230 * k, 150, 340);
  return { k, wide: true, bw, bh, pw, ph, cw, font, spots,
    pot: { x: cx - potW / 2, y: Math.min(potTop + Math.max(0, floor - potTop - potH) * 0.42, floor - potH), w: potW, h: potH },
    table: { cx, rx: R, top: rowY, mid: rowY + D, bottom: h + 120, rail: 44 * k } };
}
