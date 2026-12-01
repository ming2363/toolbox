import http, { type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

type Handler = (body: any, req: IncomingMessage) => { status?: number; json?: unknown; sse?: string[]; delayMs?: number; raw?: (res: http.ServerResponse) => void };

// 本地假模型服务：按路径返回预设 JSON 或 SSE，用于测试网关与上游客户端
export async function startFakeUpstream(handlers: Record<string, Handler>) {
  const calls: Array<{ path: string; body: any; auth: string }> = [];
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString("utf8");
    let body: any = raw;
    try { body = JSON.parse(raw); } catch { /* multipart 等非 JSON 原样保留 */ }
    const path = (req.url ?? "").replace(/^\/v1/, "");
    calls.push({ path, body, auth: String(req.headers.authorization ?? "") });
    const h = handlers[path];
    if (!h) { res.statusCode = 404; res.end(); return; }
    const out = h(body, req);
    if (out.delayMs) await new Promise((r) => setTimeout(r, out.delayMs));
    res.statusCode = out.status ?? 200;
    if (out.raw) { out.raw(res); return; }
    if (out.sse) {
      res.setHeader("content-type", "text/event-stream");
      for (const line of out.sse) res.write(`data: ${line}\n\n`);
      res.end("data: [DONE]\n\n");
    } else {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(out.json ?? {}));
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/v1`, calls, close: () => new Promise<void>((r) => server.close(() => r())) };
}
