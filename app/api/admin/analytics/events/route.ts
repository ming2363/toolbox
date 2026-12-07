import { requireAdmin } from "@/lib/server/auth/current";
import { listEvents } from "@/lib/server/analytics";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const sp = new URL(req.url).searchParams;
    const userId = Number(sp.get("userId") ?? 0);
    return json(await listEvents({
      app: sp.get("app") || undefined,
      name: sp.get("name") || undefined,
      userId: userId > 0 ? userId : undefined,
      q: sp.get("q") || undefined,
      from: sp.get("from") || undefined,
      to: sp.get("to") || undefined,
      page: Math.max(1, Number(sp.get("page") ?? 1) || 1),
    }));
  } catch (e) {
    return errorResponse(e);
  }
}
