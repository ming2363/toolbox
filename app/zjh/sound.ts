// 全部音效用 WebAudio 现场合成，不需要音频文件
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

export const isMuted = () => muted;
export function loadMuted() { try { muted = localStorage.getItem("zjh_muted") === "1"; } catch { /* 读不到就按有声音 */ } return muted; }
export function setMuted(v: boolean) { muted = v; try { localStorage.setItem("zjh_muted", v ? "1" : "0"); } catch { /* 存不下只管这一次 */ } }

// 浏览器要求先有点击才能出声，所以在按钮点击里调用
export function unlock() {
  try {
    if (!ctx) {
      const c = new AudioContext();
      master = c.createGain();
      master.gain.value = 0.5;
      master.connect(c.destination);
      ctx = c;
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* 没有声音设备就静音玩 */ }
}

function tone(freq: number, at: number, dur: number, vol = 0.3, type: OscillatorType = "sine", to?: number) {
  const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(at: number, dur: number, vol: number, freq: number, q = 1, to?: number) {
  const t = ctx!.currentTime + at, len = Math.ceil(ctx!.sampleRate * dur);
  const buf = ctx!.createBuffer(1, len, ctx!.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = buf; f.type = "bandpass"; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.value = vol;
  s.connect(f).connect(g).connect(master!);
  s.start(t);
}

const PLAY = {
  deal: () => noise(0, 0.09, 0.5, 2600, 0.8, 900),
  flip: () => { noise(0, 0.07, 0.55, 3200, 1.2); tone(520, 0.02, 0.06, 0.08, "triangle"); },
  chip: () => { for (let i = 0; i < 3; i++) { const f = 2300 + Math.random() * 900; tone(f, i * 0.045, 0.07, 0.13, "triangle"); tone(f * 1.48, i * 0.045, 0.04, 0.06); } },
  raise: () => { for (let i = 0; i < 7; i++) tone(1900 + i * 170, i * 0.035, 0.08, 0.12, "triangle"); tone(110, 0, 0.35, 0.4, "sine", 60); },
  fold: () => { noise(0, 0.16, 0.35, 700, 0.7, 260); tone(240, 0, 0.16, 0.1, "sine", 150); },
  turn: () => { tone(784, 0, 0.14, 0.16); tone(1175, 0.1, 0.22, 0.16); },
  allin: () => { for (let i = 0; i < 4; i++) tone(80, i * 0.13, 0.2, 0.55, "sine", 42); noise(0.5, 0.5, 0.35, 300, 0.6, 3000); },
  versus: () => { noise(0, 0.35, 0.5, 300, 0.7, 4200); tone(65, 0.32, 0.6, 0.6, "sine", 38); tone(1400, 0.34, 0.5, 0.07, "sawtooth", 700); },
  lose: () => { [392, 349, 294, 220].forEach((f, i) => tone(f, i * 0.14, 0.3, 0.15, "triangle")); },
  win: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, i * 0.085, 0.42, 0.18, "triangle"); tone(f * 2, i * 0.085, 0.2, 0.05); }); PLAY.shower(); },
  shower: () => { for (let i = 0; i < 16; i++) tone(2000 + Math.random() * 2200, 0.35 + i * 0.05 + Math.random() * 0.04, 0.09, 0.07, "triangle"); },
  big: () => { [262, 330, 392, 523, 784].forEach((f) => tone(f, 0, 1.1, 0.12, "sawtooth")); noise(0, 0.6, 0.25, 800, 0.5, 7000); tone(1568, 0.25, 0.9, 0.12); },
  tap: () => tone(900, 0, 0.04, 0.09, "triangle"),
};
export type SoundName = keyof typeof PLAY;
export function sfx(name: SoundName) {
  if (muted || !ctx || ctx.state !== "running") return;
  PLAY[name]();
}
