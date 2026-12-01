import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserByUsername } from "@/lib/server/users";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ username: z.string().min(1).max(20) });

export async function POST(req: Request) {
  try {
    await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const u = await findUserByUsername(p.data.username);
    if (!u || u.status !== "active") throw new HttpError(404, "USER_NOT_FOUND");
    return json({ userId: u.id, username: u.username, nickname: u.nickname });
  } catch (e) {
    return errorResponse(e);
  }
}
