import { z } from "zod";
import { verifySession } from "@/lib/server/auth/session";
import { setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ token: z.string().min(1).max(200) });

// Cookie 被浏览器清掉后用 localStorage 备份凭证恢复会话（部分国产浏览器退出即清 Cookie）
export async function POST(req: Request) {
  try {
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const v = await verifySession(p.data.token);
    if (!v) throw new HttpError(401, "UNAUTHORIZED");
    return setSessionCookie(json({ user: v.user }), p.data.token, v.expiresAt);
  } catch (e) {
    return errorResponse(e);
  }
}
