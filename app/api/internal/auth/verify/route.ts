import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { verifySession } from "@/lib/server/auth/session";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ sessionToken: z.string().min(1) });

export async function POST(req: Request) {
  try {
    await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const v = await verifySession(p.data.sessionToken);
    if (!v) throw new HttpError(401, "UNAUTHORIZED");
    const { id, username, nickname, role } = v.user;
    return json({ userId: id, username, nickname, role });
  } catch (e) {
    return errorResponse(e);
  }
}
