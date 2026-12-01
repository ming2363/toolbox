import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { getSetting, setSetting } from "@/lib/server/ai/repo";
import { costToday } from "@/lib/server/ai/quota";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ defaultDailyTokens: z.number().int().positive(), globalDailyCostCap: z.number().positive() });

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ defaultDailyTokens: await getSetting("default_daily_tokens"), globalDailyCostCap: await getSetting("global_daily_cost_cap"), costToday: await costToday() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await setSetting("default_daily_tokens", p.data.defaultDailyTokens);
    await setSetting("global_daily_cost_cap", p.data.globalDailyCostCap);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
