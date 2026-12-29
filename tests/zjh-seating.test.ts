import { describe, expect, it } from "vitest";
import { SAY_LINES, sayFont, tableLayout, type Box } from "@/app/zjh/seating";

const hit = (a: Box, b: Box) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
// 宽、高、顶栏、自己那块的高度
const SCREENS: [string, number, number, number, number][] = [
  ["小屏手机", 375, 667, 46, 186], ["手机", 390, 844, 46, 204], ["大屏手机", 430, 932, 46, 204],
  ["平板竖屏", 768, 1024, 56, 236], ["平板横屏", 1024, 768, 56, 210], ["笔记本", 1280, 720, 56, 210], ["桌面", 1440, 900, 56, 236], ["大桌面", 1920, 1080, 56, 236],
];
describe("牌桌布局", () => {
  for (const [name, w, h, top, dock] of SCREENS) for (let n = 1; n <= 8; n++) {
    it(`${name} ${w}×${h}，${n} 个对手：气泡互不遮挡，也不挡别人和底池`, () => {
      const { spots, pot } = tableLayout(n, w, h, top, dock);
      expect(spots).toHaveLength(n);
      spots.forEach((s, i) => {
        for (const b of [s.seat, s.bubble]) {
          expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(w + 0.5);
          expect(b.y).toBeGreaterThanOrEqual(top - 0.5); expect(b.y + b.h).toBeLessThanOrEqual(h - dock + 0.5);
        }
        expect(s.bubble.w).toBeGreaterThanOrEqual(100);
        for (const len of [6, 14, 20]) expect(Math.ceil(len / Math.floor((s.bubble.w - 26) / sayFont("字".repeat(len), s.bubble.w, 18)))).toBeLessThanOrEqual(SAY_LINES);
        expect(hit(s.bubble, s.seat), `${i} 挡住自己`).toBe(false);
        expect(hit(s.bubble, pot), `${i} 挡住底池`).toBe(false);
        expect(hit(s.seat, pot), `${i} 的座位压住底池`).toBe(false);
        spots.forEach((o, j) => {
          if (i === j) return;
          expect(hit(s.bubble, o.bubble), `${i} 和 ${j} 的气泡重叠`).toBe(false);
          expect(hit(s.bubble, o.seat), `${i} 的气泡挡住 ${j}`).toBe(false);
          expect(hit(s.seat, o.seat), `${i} 和 ${j} 的座位重叠`).toBe(false);
        });
      });
    });
  }
});
