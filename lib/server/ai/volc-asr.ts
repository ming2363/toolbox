import { gzipSync, gunzipSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { HttpError } from "../errors";

// 豆包流式语音识别 2.0（bigmodel_nostream）：二进制帧协议
// 帧头 4 字节：0x11（版本 1、头长 1）、(消息类型 << 4) | flags、(序列化 << 4) | 压缩、0x00；多字节整数大端
export type VolcTarget = { baseUrl: string; apiKey: string; model: string };
// 测试时注入假连接；返回的对象需实现 send(data)、close()、onopen/onmessage/onerror/onclose
export type SocketFactory = (url: string, headers: Record<string, string>) => any;

const PROTOCOL_VERSION = 0x11;
const MSG_FULL_CLIENT = 0b0001, MSG_AUDIO_ONLY = 0b0010, MSG_FULL_SERVER = 0b1001, MSG_ERROR = 0b1111;
const FLAG_LAST = 0b0010;
const SER_JSON_GZIP = 0x11, SER_RAW_GZIP = 0x01;
const CHUNK_BYTES = 6400; // 200 毫秒 16 kHz 16 位单声道
const TIMEOUT_MS = 30_000;

// 解析 WAV：必须是 RIFF/WAVE、PCM、16000 Hz、单声道、16 位；返回 data 块与时长
export function parseWav(buf: Uint8Array): { pcm: Uint8Array; seconds: number } {
  const bad = () => new HttpError(400, "AUDIO_FORMAT");
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 44) throw bad();
  const tag = (o: number) => String.fromCharCode(...buf.subarray(o, o + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw bad();
  let fmt: DataView | null = null, data: Uint8Array | null = null;
  for (let o = 12; o + 8 <= buf.length;) {
    const id = tag(o), size = dv.getUint32(o + 4, true);
    if (id === "fmt ") fmt = new DataView(buf.buffer, buf.byteOffset + o + 8, Math.min(size, 16));
    if (id === "data") { data = buf.subarray(o + 8, o + 8 + size); break; }
    o += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw bad();
  if (fmt.getUint16(0, true) !== 1 || fmt.getUint16(2, true) !== 1 || fmt.getUint32(4, true) !== 16000 || fmt.getUint16(14, true) !== 16) throw bad();
  return { pcm: data, seconds: data.length / (16000 * 2) };
}

// 帧编码：4 字节头 + 4 字节大端长度 + gzip 后的负载
const frame = (type: number, flags: number, ser: number, payload: Uint8Array) => {
  const b = new Uint8Array(8 + payload.length);
  b[0] = PROTOCOL_VERSION; b[1] = (type << 4) | flags; b[2] = ser; b[3] = 0x00;
  new DataView(b.buffer).setUint32(4, payload.length);
  b.set(payload, 8);
  return b;
};
const gz = (s: string | Uint8Array) => new Uint8Array(gzipSync(Buffer.isBuffer(s) || s instanceof Uint8Array ? s : Buffer.from(s as string)));

export function encodeFullRequest(json: unknown): Uint8Array { return frame(MSG_FULL_CLIENT, 0b0000, SER_JSON_GZIP, gz(JSON.stringify(json))); }
// 消息类型 0b0010，flags 中间包 0b0000 / 最后一包 0b0010
export function encodeAudio(chunk: Uint8Array, last: boolean): Uint8Array { return frame(MSG_AUDIO_ONLY, last ? FLAG_LAST : 0b0000, SER_RAW_GZIP, gz(chunk)); }

// 服务端响应：结果帧（头 + 4 字节序号 + 4 字节长度 + 负载），错误帧（头 + 4 字节错误码 + 4 字节长度 + 消息）
export function decodeServerFrame(buf: Uint8Array): { kind: "result"; last: boolean; json: any } | { kind: "error"; code: number; message: string } {
  if (buf.length < 12) throw new HttpError(502, "UPSTREAM_ERROR");
  const type = buf[1]! >> 4, flags = buf[1]! & 0b1111, compressed = buf[2]! & 0b1111;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const len = dv.getUint32(8);
  const body = buf.subarray(12, 12 + len);
  const text = (compressed === 1 ? gunzipSync(Buffer.from(body)) : Buffer.from(body)).toString("utf8");
  if (type === MSG_ERROR) return { kind: "error", code: dv.getInt32(4), message: text };
  return { kind: "result", last: (flags & FLAG_LAST) !== 0, json: JSON.parse(text) };
}

// 服务端帧：Node 设了 binaryType 后是 ArrayBuffer；浏览器实现可能直接给 Uint8Array/Buffer
function toBytes(data: unknown): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data instanceof Uint8Array) return data;
  console.error("豆包语音收到无法解析的帧类型", typeof data, (data as object)?.constructor?.name);
  throw new HttpError(502, "UPSTREAM_ERROR");
}

type Socket = { send(data: Uint8Array): void; close(): void; binaryType?: string; onopen: (() => void) | null; onmessage: ((e: { data: Uint8Array }) => void) | null; onerror: ((e: unknown) => void) | null; onclose: (() => void) | null };

export async function transcribeVolc(t: VolcTarget, wav: Uint8Array, opts?: { socket?: SocketFactory; timeoutMs?: number }): Promise<{ text: string; seconds: number }> {
  const { pcm, seconds } = parseWav(wav);
  const url = t.baseUrl;
  const headers: Record<string, string> = {
    "X-Api-Key": t.apiKey,
    "X-Api-Resource-Id": t.model,
    "X-Api-Request-Id": randomUUID(),
    "X-Api-Connect-Id": randomUUID(),
    "X-Api-Sequence": "-1",
  };
  return new Promise((resolve, reject) => {
    let ws: any;
    const fail = (e: unknown) => {
      clearTimeout(timer);
      try { ws?.close(); } catch { /* 已关闭 */ }
      reject(e instanceof HttpError ? e : new HttpError(502, "UPSTREAM_ERROR"));
    };
    const timer = setTimeout(() => fail(new HttpError(504, "UPSTREAM_TIMEOUT")), opts?.timeoutMs ?? TIMEOUT_MS);
    const done = (out: { text: string; seconds: number }) => { clearTimeout(timer); try { ws.close(); } catch { /* 已关闭 */ } resolve(out); };
    const open = () => {
      ws.onmessage = (e: { data: unknown }) => {
        try {
          const f = decodeServerFrame(toBytes(e.data));
          if (f.kind === "error") { console.error("豆包语音返回错误", f.code, f.message); fail(new HttpError(502, "UPSTREAM_ERROR")); return; }
          if (f.kind === "result" && f.last) done({ text: String(f.json?.result?.text ?? ""), seconds });
        } catch (err) { fail(err); }
      };
      ws.onerror = () => fail(new HttpError(502, "UPSTREAM_ERROR"));
      ws.onclose = () => fail(new HttpError(502, "UPSTREAM_ERROR"));
      // 先发参数包，再按 200 毫秒一包连续发 PCM，最后一包带结束标记
      ws.send(encodeFullRequest({
        user: { uid: "toolbox" },
        audio: { format: "pcm", codec: "raw", rate: 16000, bits: 16, channel: 1 },
        request: { model_name: "bigmodel", enable_itn: true, enable_punc: true },
      }));
      for (let o = 0; o < pcm.length; o += CHUNK_BYTES) ws.send(encodeAudio(pcm.subarray(o, o + CHUNK_BYTES), o + CHUNK_BYTES >= pcm.length));
    };
    try {
      // Node 内置 WebSocket 运行时支持 headers 选项（Node ≥ 22），类型声明未包含，这里断言
      ws = opts?.socket ? opts.socket(url, headers) : new (WebSocket as unknown as new (u: string, o: { headers: Record<string, string> }) => Socket)(url, { headers });
      // Node 内置 WebSocket 默认给 Blob，读不出字节；假连接没有这个属性也没关系
      if ("binaryType" in ws) ws.binaryType = "arraybuffer";
    } catch {
      clearTimeout(timer);
      reject(new HttpError(502, "UPSTREAM_ERROR"));
      return;
    }
    ws.onopen = open;
    ws.onerror = () => fail(new HttpError(502, "UPSTREAM_ERROR"));
    ws.onclose = () => fail(new HttpError(502, "UPSTREAM_ERROR"));
  });
}
