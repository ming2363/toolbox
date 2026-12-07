import { requireAdmin } from "@/lib/server/auth/current";
import { analyticsSummary, parseDays } from "@/lib/server/analytics";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const days = parseDays(new URL(req.url).searchParams.get("days"));
    return json(await analyticsSummary(days));
  } catch (e) {
    return errorResponse(e);
  }
}
