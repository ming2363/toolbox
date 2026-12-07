import { z } from "zod";
import { createUser, findUserByUsername } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { clientIp, setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  username: z.string().regex(/^[A-Za-z0-9_]{3,20}$/),
  password: z.string().min(8).max(72),
  nickname: z.string().trim().min(1).max(32),
});

export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new HttpError(400, "INVALID_INPUT");
    if (await findUserByUsername(parsed.data.username)) throw new HttpError(409, "USERNAME_TAKEN");
    const user = await createUser(parsed.data).catch((e: unknown) => {
      // 两个请求同时通过上面的检查时，由唯一键兜底
      if ((e as { code?: string })?.code === "ER_DUP_ENTRY") throw new HttpError(409, "USERNAME_TAKEN");
      throw e;
    });
    const s = await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? undefined, ip: clientIp(req) });
    return setSessionCookie(json({ user, token: s.token }, { status: 201 }), s.token, s.expiresAt);
  } catch (e) {
    return errorResponse(e);
  }
}
