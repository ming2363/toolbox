import { z } from "zod";
import { findUserByUsername } from "@/lib/server/users";
import { verifyPassword } from "@/lib/server/auth/password";
import { createSession } from "@/lib/server/auth/session";
import { checkLoginAllowed, recordLoginAttempt } from "@/lib/server/auth/rate-limit";
import { clientIp, setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ username: z.string().min(1).max(20), password: z.string().min(1).max(72) });

export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new HttpError(400, "INVALID_INPUT");
    const { username, password } = parsed.data;
    const ip = clientIp(req);
    const allow = await checkLoginAllowed(username, ip);
    if (!allow.allowed) return json({ code: "LOCKED", retryAfterSec: allow.retryAfterSec }, { status: 429 });
    const user = await findUserByUsername(username);
    const ok = !!user && user.status === "active" && (await verifyPassword(user.password_hash, password));
    await recordLoginAttempt(username, ip, ok);
    if (!ok || !user) throw new HttpError(401, "INVALID_CREDENTIALS");
    const s = await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? undefined, ip });
    const { password_hash: _, ...safe } = user;
    return setSessionCookie(json({ user: safe, token: s.token }), s.token, s.expiresAt);
  } catch (e) {
    return errorResponse(e);
  }
}
