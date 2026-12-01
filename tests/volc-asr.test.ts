import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gzipSync, gunzipSync } from "node:zlib";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createProvider, createRoute } from "@/lib/server/ai/repo";
import { database } from "@/lib/server/db";
import { decodeServerFrame, encodeAudio, encodeFullRequest, parseWav, transcribeVolc, type SocketFactory } from "@/lib/server/ai/volc-asr";
import { gatewayAsr } from "@/lib/server/ai/gateway";
import { startFakeUpstream } from "./helpers/fake-upstream";

// 构造 WAV：RIFF 头 + fmt + data
function wav(rate: number, channels: number, bits: number, samples: number, format = 1) {
  const bytes = (samples * channels * bits) / 8;
  const buf = Buffer.alloc(44 + bytes);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + bytes, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(format, 20); buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE((rate * channels * bits) / 8, 28); buf.writeUInt16LE((channels * bits) / 8, 32); buf.writeUInt16LE(bits, 34);
  buf.write("data", 36); buf.writeUInt32LE(bytes, 40);
  return new Uint8Array(buf);
}

// 假连接：记录收到的帧，按顺序回放预设的服务端帧
// 拆帧：头 1 字节在 [1]，负载从第 8 字节起（去掉 4 字节长度）
type Sent = { header: Uint8Array; payload: Uint8Array };
const split = (f: Uint8Array): Sent => ({ header: f.subarray(0, 2), payload: f.subarray(8) });
function fakeSocket(replies: Uint8Array[], opts: { arrayBuffer?: boolean; hang?: boolean } = {}) {
  const sent: Sent[] = [];
  const s: any = {
    sent, OPEN: 1, readyState: 1, closeCode: null as number | null,
    binaryType: "blob",
    // 记录连接参数，供请求头断言
    connect(url: string, headers: Record<string, string>) { s.url = url; s.headers = headers; },
    send(f: Uint8Array) {
      sent.push(split(f));
      if (opts.hang) return;
      const r = replies.shift();
      if (r) setTimeout(() => s.onmessage?.({ data: opts.arrayBuffer ? r.slice().buffer : r }), 0);
    },
    close() { s.readyState = 3; s.closeCode = 1000; },
  };
  setTimeout(() => s.onopen?.(), 0);
  return s;
}

describe("豆包语音适配器", () => {
  beforeEach(resetDb);

  it("parseWav：合法文件返回 PCM 与时长；采样率、声道、格式不对抛 AUDIO_FORMAT", () => {
    const ok = parseWav(wav(16000, 1, 16, 16000));
    expect(ok.pcm).toHaveLength(32000);
    expect(ok.seconds).toBe(1);
    expect(() => parseWav(wav(48000, 1, 16, 48000))).toThrow(expect.objectContaining({ code: "AUDIO_FORMAT" }));
    expect(() => parseWav(wav(16000, 2, 16, 16000))).toThrow(expect.objectContaining({ code: "AUDIO_FORMAT" }));
    expect(() => parseWav(wav(16000, 1, 16, 16000, 3))).toThrow(expect.objectContaining({ code: "AUDIO_FORMAT" }));
    expect(() => parseWav(new Uint8Array([1, 2, 3]))).toThrow(expect.objectContaining({ code: "AUDIO_FORMAT" }));
  });

  it("帧编码：参数包与音频包的头和 gzip 负载", () => {
    const full = encodeFullRequest({ user: { uid: "toolbox" } });
    expect([...full.slice(0, 4)]).toEqual([0x11, 0x10, 0x11, 0x00]);
    expect(JSON.parse(gunzipSync(Buffer.from(full.slice(8))).toString())).toEqual({ user: { uid: "toolbox" } });
    expect(Buffer.from(full.slice(4, 8)).readUInt32BE(0)).toBe(full.length - 8);
    const a = encodeAudio(new Uint8Array([1, 2, 3]), false);
    expect([...a.slice(0, 4)]).toEqual([0x11, 0x20, 0x01, 0x00]);
    const last = encodeAudio(new Uint8Array([1, 2, 3]), true);
    expect([...last.slice(0, 4)]).toEqual([0x11, 0x22, 0x01, 0x00]);
  });

  it("帧解码：结果帧、最后一包标记、错误帧", () => {
    const result = (json: unknown, flags: number) => { const p = gzipSync(Buffer.from(JSON.stringify(json))); const b = Buffer.alloc(12 + p.length); b[0] = 0x11; b[1] = 0x90 | flags; b[2] = 0x11; b[3] = 0; b.writeUInt32BE(7, 4); b.writeUInt32BE(p.length, 8); p.copy(b, 12); return new Uint8Array(b); };
    expect(decodeServerFrame(result({ result: { text: "你好" } }, 0b0000))).toEqual({ kind: "result", last: false, json: { result: { text: "你好" } } });
    expect(decodeServerFrame(result({ result: { text: "你好" } }, 0b0010))).toMatchObject({ last: true });
    const e = Buffer.alloc(12 + 3); e[0] = 0x11; e[1] = 0xf0; e[2] = 0x00; e[3] = 0; e.writeInt32BE(45000081, 4); e.writeUInt32BE(3, 8); e.write("bad", 12);
    expect(decodeServerFrame(new Uint8Array(e))).toEqual({ kind: "error", code: 45000081, message: "bad" });
  });

  it("transcribeVolc：假连接走完完整流程，按 200 毫秒切包，最后一包带结束标记", async () => {
    const pcmLen = 16000 * 2 * 1.5; // 1.5 秒
    const w = wav(16000, 1, 16, 24000);
    const final = (() => { const p = gzipSync(Buffer.from(JSON.stringify({ result: { text: "今天吃了一碗面" } }))); const b = Buffer.alloc(12 + p.length); b[0] = 0x11; b[1] = 0x92; b[2] = 0x11; b[3] = 0; b.writeUInt32BE(1, 4); b.writeUInt32BE(p.length, 8); p.copy(b, 12); return new Uint8Array(b); })();
    let sock: any;
    const factory: SocketFactory = (url, headers) => { sock = fakeSocket([final]); sock.connect(url, headers); return sock; };
    const out = await transcribeVolc({ baseUrl: "wss://x/bigmodel_nostream", apiKey: "k", model: "volc.seedasr.sauc.duration" }, w, { socket: factory });
    expect(out).toEqual({ text: "今天吃了一碗面", seconds: 1.5 });
    expect(pcmLen / 6400).toBe(7.5);
    // 第 1 帧是参数包，之后是音频包：8 包，最后一包 last
    const audio = sock.sent.slice(1);
    expect(audio).toHaveLength(8);
    expect(audio.at(-1)!.header[1]).toBe(0x22);
    expect(audio.slice(0, -1).every((s: Sent) => s.header[1] === 0x20)).toBe(true);
    const total = audio.reduce((n: number, s: Sent) => n + gunzipSync(Buffer.from(s.payload)).length, 0);
    expect(total).toBe(pcmLen);
    // 连接时带 5 个请求头，资源 ID 等于模型名
    expect(Object.keys(sock.headers).sort()).toEqual(["X-Api-Connect-Id", "X-Api-Key", "X-Api-Request-Id", "X-Api-Resource-Id", "X-Api-Sequence"]);
    expect(sock.headers["X-Api-Key"]).toBe("k");
    expect(sock.headers["X-Api-Resource-Id"]).toBe("volc.seedasr.sauc.duration");
    expect(sock.headers["X-Api-Sequence"]).toBe("-1");
    expect(sock.headers["X-Api-Request-Id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(sock.headers["X-Api-Connect-Id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("transcribeVolc：服务端帧是 ArrayBuffer 时也能拿到文字", async () => {
    const final = (() => { const p = gzipSync(Buffer.from(JSON.stringify({ result: { text: "ArrayBuffer 结果" } }))); const b = Buffer.alloc(12 + p.length); b[0] = 0x11; b[1] = 0x92; b[2] = 0x11; b[3] = 0; b.writeUInt32BE(1, 4); b.writeUInt32BE(p.length, 8); p.copy(b, 12); return new Uint8Array(b); })();
    const out = await transcribeVolc({ baseUrl: "wss://x/bigmodel_nostream", apiKey: "k", model: "m" }, wav(16000, 1, 16, 1600), { socket: (_u, _h) => fakeSocket([final], { arrayBuffer: true }) });
    expect(out.text).toBe("ArrayBuffer 结果");
  });

  it("transcribeVolc：收到错误帧抛 UPSTREAM_ERROR(502)", async () => {
    const e = Buffer.alloc(12 + 3); e[0] = 0x11; e[1] = 0xf0; e[2] = 0x00; e[3] = 0; e.writeInt32BE(45000081, 4); e.writeUInt32BE(3, 8); e.write("bad", 12);
    await expect(transcribeVolc({ baseUrl: "wss://x/bigmodel_nostream", apiKey: "k", model: "m" }, wav(16000, 1, 16, 1600), { socket: () => fakeSocket([new Uint8Array(e)]) })).rejects.toMatchObject({ status: 502, code: "UPSTREAM_ERROR" });
  });

  it("transcribeVolc：没有回复时超时抛 UPSTREAM_TIMEOUT(504)", async () => {
    await expect(transcribeVolc({ baseUrl: "wss://x/bigmodel_nostream", apiKey: "k", model: "m" }, wav(16000, 1, 16, 1600), { socket: () => fakeSocket([], { hang: true }), timeoutMs: 20 })).rejects.toMatchObject({ status: 504, code: "UPSTREAM_TIMEOUT" });
  });

  it("gatewayAsr：OpenAI 类型的 asr 路由也按 WAV 时长计费", async () => {
    const fake = await startFakeUpstream({ "/audio/transcriptions": () => ({ json: { text: "四秒半" } }) });
    try {
      const p = await createProvider({ name: "new-api", baseUrl: fake.url, apiKey: "sk-a", models: ["asr-model"] });
      await createRoute({ purpose: "asr", providerId: p.id, model: "asr-model", inputPrice: 36, outputPrice: 0 });
      const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
      const text = await gatewayAsr({ user: u, appCode: "health" }, new Blob([wav(16000, 1, 16, 72000)]) as any, "voice.wav");
      expect(text).toBe("四秒半");
      const [rows] = await database().query<any[]>("SELECT input_tokens, cost, status FROM ai_calls WHERE purpose = 'asr'");
      expect(Number(rows[0].input_tokens)).toBe(0);
      expect(Number(rows[0].cost)).toBeCloseTo((4.5 / 3600) * 36, 6);
      expect(rows[0].status).toBe("ok");
    } finally { fake.close(); }
  });

  it("gatewayAsr：volc_asr 路由按时长计费，Token 记 0", async () => {
    const p = await createProvider({ name: "豆包", kind: "volc_asr", baseUrl: "wss://x/bigmodel_nostream", apiKey: "k-volc", models: ["volc.seedasr.sauc.duration"] });
    await createRoute({ purpose: "asr", providerId: p.id, model: "volc.seedasr.sauc.duration", inputPrice: 36, outputPrice: 0 });
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const appCode = "fate";
    const text = await gatewayAsr({ user: u, appCode }, new Blob([wav(16000, 1, 16, 72000)]) as any, "voice.wav", { socket: (_u, _h) => fakeSocket([(() => { const p = gzipSync(Buffer.from(JSON.stringify({ result: { text: "四秒半" } }))); const b = Buffer.alloc(12 + p.length); b[0] = 0x11; b[1] = 0x92; b[2] = 0x11; b[3] = 0; b.writeUInt32BE(1, 4); b.writeUInt32BE(p.length, 8); p.copy(b, 12); return new Uint8Array(b); })()]) });
    expect(text).toBe("四秒半");
    const [rows] = await database().query<any[]>("SELECT input_tokens, output_tokens, cost, status FROM ai_calls WHERE purpose = 'asr'");
    expect(Number(rows[0].input_tokens)).toBe(0);
    expect(Number(rows[0].cost)).toBeCloseTo((4.5 / 3600) * 36, 6);
    expect(rows[0].status).toBe("ok");
  });
});
