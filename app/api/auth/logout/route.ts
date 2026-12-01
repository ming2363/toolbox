import { readToken, clearSessionCookie } from "@/lib/server/auth/cookies";
import { revokeSession } from "@/lib/server/auth/session";

export async function POST(req: Request) {
  const token = readToken(req);
  if (token) await revokeSession(token);
  return clearSessionCookie(new Response(null, { status: 204 }));
}
