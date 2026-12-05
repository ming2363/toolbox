import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { getSetting, setSetting } from "@/lib/server/ai/repo";
import { costToday } from "@/lib/server/ai/quota";
import { isWebSearchConfigured } from "@/lib/server/ai/web-search";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  defaultDailyTokens: z.number().int().positive().optional(),
  globalDailyCostCap: z.number().positive().optional(),
  webSearchEnabled: z.boolean().optional(),
}).refine((d) => d.defaultDailyTokens !== undefined || d.globalDailyCostCap !== undefined || d.webSearchEnabled !== undefined);

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({
      defaultDailyTokens: await getSetting("default_daily_tokens"),
      globalDailyCostCap: await getSetting("global_daily_cost_cap"),
      webSearchEnabled: (await getSetting("web_search_enabled")) !== 0,
      webSearchConfigured: isWebSearchConfigured(),
      costToday: await costToday(),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    if (p.data.defaultDailyTokens !== undefined) await setSetting("default_daily_tokens", p.data.defaultDailyTokens);
    if (p.data.globalDailyCostCap !== undefined) await setSetting("global_daily_cost_cap", p.data.globalDailyCostCap);
    if (p.data.webSearchEnabled !== undefined) await setSetting("web_search_enabled", p.data.webSearchEnabled ? 1 : 0);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
