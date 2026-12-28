// 粒子和筹码飞行：直接操作 DOM，不经过 React，避免整桌重绘
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; kind: "spark" | "coin"; rot: number; vr: number };
export class Particles {
  private list: P[] = [];
  private raf = 0;
  private last = 0;
  constructor(private cv: HTMLCanvasElement) {}
  private fit() {
    const d = Math.min(devicePixelRatio || 1, 2), w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (this.cv.width !== w * d || this.cv.height !== h * d) { this.cv.width = w * d; this.cv.height = h * d; }
    return { d, w, h };
  }
  sparks(x: number, y: number, n = 40, colors = ["#FFE9B0", "#E9C27A", "#FF7A4D"], power = 420) {
    if (calm()) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = power * (0.25 + Math.random() * 0.75);
      this.list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: 0, max: 0.5 + Math.random() * 0.6, size: 1.5 + Math.random() * 2.5, color: colors[i % colors.length]!, kind: "spark", rot: 0, vr: 0 });
    }
    this.start();
  }
  coins(n = 70) {
    if (calm()) return;
    const { w } = this.fit();
    for (let i = 0; i < n; i++) {
      this.list.push({ x: Math.random() * w, y: -20 - Math.random() * 380, vx: (Math.random() - 0.5) * 60, vy: 180 + Math.random() * 240, life: 0, max: 3.4, size: 6 + Math.random() * 7, color: Math.random() < 0.8 ? "#E9C27A" : "#D0312D", kind: "coin", rot: Math.random() * 6, vr: 3 + Math.random() * 7 });
    }
    this.start();
  }
  private start() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; this.list = []; }
  private tick = (now: number) => {
    const dt = Math.min(0.04, (now - this.last) / 1000);
    this.last = now;
    const { d, w, h } = this.fit();
    const c = this.cv.getContext("2d")!;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    this.list = this.list.filter((p) => (p.life += dt) < p.max && p.y < h + 30);
    for (const p of this.list) {
      p.vy += (p.kind === "coin" ? 320 : 520) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      c.globalAlpha = Math.min(1, (p.max - p.life) * 2.5);
      c.fillStyle = p.color;
      if (p.kind === "spark") {
        c.strokeStyle = p.color; c.lineWidth = p.size; c.lineCap = "round";
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); c.stroke();
      } else {
        const sx = Math.abs(Math.cos(p.rot)) * 0.9 + 0.1;
        c.beginPath(); c.ellipse(p.x, p.y, p.size * sx, p.size, 0.2, 0, 7); c.fill();
        c.fillStyle = "rgba(90,45,5,.35)";
        c.beginPath(); c.ellipse(p.x, p.y, p.size * sx * 0.62, p.size * 0.62, 0.2, 0, 7); c.fill();
      }
    }
    c.globalAlpha = 1;
    if (this.list.length) this.raf = requestAnimationFrame(this.tick);
    else { c.clearRect(0, 0, w, h); this.raf = 0; }
  };
}

const center = (el: Element, box: DOMRect) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top }; };
export function centerIn(layer: Element, el: Element) { return center(el, layer.getBoundingClientRect()); }

const CHIP_COLORS = ["#C4161C", "#E9C27A", "#2B6CB0", "#2F855A", "#F1E6D2"];
export function flyChips(layer: HTMLElement, from: Element, to: Element, count: number, gap = 45) {
  if (calm()) return;
  const box = layer.getBoundingClientRect(), a = center(from, box), b = center(to, box);
  for (let i = 0; i < Math.min(14, Math.max(1, count)); i++) {
    const el = document.createElement("i");
    el.className = "fly-chip";
    el.style.setProperty("--c", CHIP_COLORS[i % CHIP_COLORS.length]!);
    layer.append(el);
    const ex = b.x + (Math.random() - 0.5) * 46, ey = b.y + (Math.random() - 0.5) * 22;
    const mx = (a.x + ex) / 2 + (Math.random() - 0.5) * 40, my = Math.min(a.y, ey) - 34 - Math.random() * 34;
    const an = el.animate([
      { transform: `translate(${a.x}px,${a.y}px) scale(.6)`, opacity: 0 },
      { transform: `translate(${a.x}px,${a.y}px) scale(1)`, opacity: 1, offset: 0.08 },
      { transform: `translate(${mx}px,${my}px) scale(1.15) rotate(200deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${ex}px,${ey}px) scale(.9) rotate(360deg)`, opacity: 1, offset: 0.92 },
      { transform: `translate(${ex}px,${ey}px) scale(.8) rotate(360deg)`, opacity: 0 },
    ], { duration: 560, delay: i * gap, easing: "cubic-bezier(.3,.1,.3,1)", fill: "both" });
    an.onfinish = () => el.remove();
  }
}
export function shake(el: Element | null, power = 8) {
  if (!el || calm()) return;
  const k = [0, -1, 0.8, -0.6, 0.4, -0.2, 0];
  el.animate(k.map((v, i) => ({ transform: `translate(${v * power}px,${(i % 2 ? 1 : -1) * v * power * 0.5}px)` })), { duration: 380, easing: "ease-out" });
}

// 对手座位：竖屏沿倒 U 形、横屏沿椭圆上弧，按弧长均匀分布；顺序从真人左手边起
export function seatPoints(n: number, w: number, h: number, seatW: number, seatH: number): { x: number; y: number; side: "left" | "top" | "right" }[] {
  const pts: [number, number][] = [];
  const portrait = w < h * 1.15;
  const L = seatW / 2 + 4, R = w - L, T = seatH / 2 + 2, B = h - seatH / 2 - 2;
  if (portrait) {
    pts.push([L, B], [L, T + 24], [L + 24, T], [R - 24, T], [R, T + 24], [R, B]);
  } else {
    const cx = w / 2, cy = h * 0.6, rx = Math.min(w / 2 - seatW * 0.66, h * 1.12), ry = cy - T;
    for (let k = 0; k <= 80; k++) { const a = Math.PI * (1.1 - (1.2 * k) / 80); pts.push([cx + Math.cos(a) * rx, Math.min(B, cy - Math.sin(a) * ry)]); }
  }
  const len = [0];
  for (let k = 1; k < pts.length; k++) len.push(len[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
  const total = len.at(-1)!;
  return Array.from({ length: n }, (_, i) => {
    const want = (total * (i + 0.5)) / n;
    let k = 1;
    while (len[k]! < want) k++;
    const t = (want - len[k - 1]!) / (len[k]! - len[k - 1]! || 1);
    const x = pts[k - 1]![0] + (pts[k]![0] - pts[k - 1]![0]) * t, y = pts[k - 1]![1] + (pts[k]![1] - pts[k - 1]![1]) * t;
    return { x, y, side: x < w * 0.34 ? "left" : x > w * 0.66 ? "right" : "top" };
  });
}
