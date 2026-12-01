import { requireUser } from "@/lib/server/auth/current";
import { clearSessionCookie } from "@/lib/server/auth/cookies";
import { revokeAllSessions } from "@/lib/server/auth/session";
import { errorResponse } from "@/lib/server/errors";

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    await revokeAllSessions(user.id);
    return clearSessionCookie(new Response(null, { status: 204 }));
  } catch (e) {
    return errorResponse(e);
  }
}
