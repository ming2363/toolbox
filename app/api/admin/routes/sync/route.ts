import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { PURPOSES, getProviderKind, syncRoutesForPurpose, type Purpose } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  purpose: z.enum(PURPOSES as [string, ...string[]]),
  providerId: z.number().int().positive(),
  models: z.array(z.string().min(1).max(128)),
  defaultModel: z.string().min(1).max(128).optional(),
});

export async function PUT(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    if (p.data.purpose !== "asr" && (await getProviderKind(p.data.providerId)) === "volc_asr") {
      throw new HttpError(400, "ROUTE_KIND_MISMATCH");
    }
    const routes = await syncRoutesForPurpose({
      purpose: p.data.purpose as Purpose,
      providerId: p.data.providerId,
      models: p.data.models,
      defaultModel: p.data.defaultModel,
    });
    return json({ routes });
  } catch (e) {
    return errorResponse(e);
  }
}
