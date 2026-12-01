import { requireAdmin } from "@/lib/server/auth/current";
import { listUsers } from "@/lib/server/users";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const q = new URL(req.url).searchParams.get("q") ?? undefined;
    return json({ users: await listUsers(q) });
  } catch (e) {
    return errorResponse(e);
  }
}
