// 炸金花牌室背景和呢面纹理：用代码画好再导出 webp。用法：node prototype/zjh-art/scene.mjs
import { createRequire } from "node:module";
const root = new URL("../../", import.meta.url).pathname, out = `${root}public/zjh/`;
const sharp = createRequire(root + "node_modules/.pnpm/node_modules/x.js")("sharp");
const lin = (id, stops, dir = "x1='0' y1='0' x2='0' y2='1'") => `<linearGradient id="${id}" ${dir}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</linearGradient>`;
const rad = (id, stops, at = "cx='.5' cy='.5' r='.5'") => `<radialGradient id="${id}" ${at}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</radialGradient>`;
// 牌室背景：木墙、夜景窗和灯笼光斑，整体虚化
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const dots = Array.from({ length: 90 }, () => { const side = rnd() < 0.5 ? 0 : 1; return `<circle cx="${(side ? 1130 : 130) + rnd() * 340}" cy="${120 + rnd() * 330}" r="${4 + rnd() * 13}" fill="${["#FFC56B", "#FF8A4C", "#7FC8FF", "#FFE7B0"][Math.floor(rnd() * 4)]}" opacity="${0.15 + rnd() * 0.45}"/>`; }).join("");
const win = (x) => `<rect x="${x}" y="100" width="380" height="370" fill="#0E1A2B"/>`;
const frame = (x) => `<g fill="none" stroke="#5B3420" stroke-width="16"><rect x="${x}" y="100" width="380" height="370"/><path d="M${x + 190} 100V470M${x} 285H${x + 380}" stroke-width="9"/></g>`;
const room = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000"><defs>${lin("wall", [[0, "#4A2C22"], [0.6, "#2E1A15"], [1, "#160C0A"]])}${rad("lamp", [[0, "#FFD48A", 0.75], [0.4, "#F09A4A", 0.22], [1, "#000", 0]])}${rad("vig", [[0.35, "#000", 0], [1, "#070302", 0.85]], "cx='.5' cy='.42' r='.75'")}<filter id="soft"><feGaussianBlur stdDeviation="5"/></filter></defs>
<g filter="url(#soft)"><rect width="1600" height="1000" fill="url(#wall)"/>${Array.from({ length: 21 }, (_, i) => `<rect x="${i * 80}" width="3" height="1000" fill="#1A0D0A" opacity=".6"/>`).join("")}
${win(110)}${win(1110)}${dots}${frame(110)}${frame(1110)}<rect y="560" width="1600" height="440" fill="#24130E"/><rect y="552" width="1600" height="16" fill="#6B4027"/>
<rect x="640" y="130" width="320" height="230" fill="#6B4027"/><rect x="658" y="148" width="284" height="194" fill="#24443C"/><circle cx="800" cy="245" r="62" fill="#D8A04C" opacity=".75"/><circle cx="800" cy="245" r="44" fill="#A6322A"/></g>
<ellipse cx="800" cy="260" rx="760" ry="470" fill="url(#lamp)"/><rect width="1600" height="1000" fill="url(#vig)"/></svg>`;
// 呢面纹理：随机绒毛，平铺在桌面上
const N = 128, nap = Buffer.alloc(N * N * 4);
for (let i = 0; i < N * N; i++) { const v = rnd(); nap.fill(v < 0.5 ? 0 : 255, i * 4, i * 4 + 3); nap[i * 4 + 3] = Math.round(Math.abs(v - 0.5) * 34); }
await sharp(nap, { raw: { width: N, height: N, channels: 4 } }).webp({ quality: 60, alphaQuality: 60 }).toFile(`${out}felt.webp`);
await sharp(Buffer.from(room)).webp({ quality: 72 }).toFile(`${out}room.webp`);
