import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { createProvider, listProviders } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ name: z.string().min(1).max(64), kind: z.enum(["openai", "volc_asr"]).default("openai"), baseUrl: z.string().url(), apiKey: z.string().min(4), models: z.array(z.string().min(1)).min(1) });

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ providers: await listProviders() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    return json({ provider: await createProvider(p.data) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
