import { env } from "../env";

export const COOKIE = "tb_session";

export function readToken(req: Request): string | null {
  const m = /(?:^|;\s*)tb_session=([^;]+)/.exec(req.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): Response {
  const maxAge = Math.max(0, Math.round((expiresAt.getTime() - Date.now()) / 1000));
  const secure = env().COOKIE_SECURE === "true" ? "; Secure" : "";
  res.headers.append("set-cookie", `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
  return res;
}

export function clearSessionCookie(res: Response): Response {
  res.headers.append("set-cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
}

export function clientIp(req: Request): string {
  // Nginx 设置 X-Real-IP 为真实地址；没有时取 X-Forwarded-For 的最后一个值（$proxy_add_x_forwarded_for 追加的那一段）
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}
