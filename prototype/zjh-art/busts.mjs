// 炸金花人物半身像：把抠好底的立绘（cut/*.webp）裁成统一头部大小的方图。
// 用法：node prototype/zjh-art/busts.mjs [预览图路径]
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
const root = new URL("../../", import.meta.url).pathname, here = `${root}prototype/zjh-art/cut/`, out = `${root}public/zjh/`;
const sharp = createRequire(root + "node_modules/.pnpm/node_modules/x.js")("sharp");
// 裁切框：左、上、边长，按原图边长的比例
const BOX = {
  darouhe: [0.11, 0.07, 0.79], dizhu: [0.1, 0.075, 0.8], xiaobaizi: [0.085, 0.035, 0.78], emoge: [0.12, 0.035, 0.77],
  taomei: [0.105, 0.065, 0.78], hemu: [0.055, 0.06, 0.8], haiying: [0.105, 0.065, 0.78], xiaohei: [0.115, 0.07, 0.8],
};
const S = 640, imgs = {};
// 两侧被裁断的肩膀淡出，不留直边
const fade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".07" stop-color="#fff"/><stop offset=".93" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="${S}" height="${S}" fill="url(#g)"/></svg>`);
for (const [k, [x, y, w]] of Object.entries(BOX)) {
  if (!existsSync(`${here}${k}.webp`)) continue;
  const { width: W } = await sharp(`${here}${k}.webp`).metadata(), side = Math.round(w * W);
  const box = await sharp(`${here}${k}.webp`).extract({ left: Math.round(x * W), top: Math.round(y * W), width: side, height: side }).resize(S, S).png().toBuffer();
  imgs[k] = await sharp(box).composite([{ input: fade, blend: "dest-in" }]).png().toBuffer();
  await sharp(imgs[k]).webp({ quality: 84, alphaQuality: 92 }).toFile(`${out}${k}.webp`);
}
if (process.argv[2]) {
  const keys = Object.keys(imgs), G = 440;
  const big = await Promise.all(keys.map(async (k, i) => ({ input: await sharp(imgs[k]).resize(G - 20).toBuffer(), left: (i % 4) * G + 10, top: Math.floor(i / 4) * G + 10 })));
  const small = await Promise.all(keys.map(async (k, i) => ({ input: await sharp(imgs[k]).resize(76).toBuffer(), left: i * 110 + 20, top: G * 2 + 10 })));
  await sharp({ create: { width: G * 4, height: G * 2 + 100, channels: 3, background: "#3B241B" } }).composite([...big, ...small]).jpeg({ quality: 90 }).toFile(process.argv[2]);
}
