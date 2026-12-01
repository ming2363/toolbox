import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { findUserByUsername, updatePassword } from "@/lib/server/users";
import { verifyPassword } from "@/lib/server/auth/password";
import { revokeAllSessions } from "@/lib/server/auth/session";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(8).max(72) });

export async function POST(req: Request) {
  try {
    const { user, token } = await requireUser(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const full = await findUserByUsername(user.username);
    if (!full || !(await verifyPassword(full.password_hash, p.data.oldPassword))) throw new HttpError(400, "WRONG_PASSWORD");
    await updatePassword(user.id, p.data.newPassword);
    await revokeAllSessions(user.id, token);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
