import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { PURPOSES, createRoute, getProviderKind, listRoutes } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Price = z.number().nonnegative();
const Base = z.object({
  purpose: z.enum(PURPOSES as [string, ...string[]]),
  providerId: z.number().int().positive(),
  model: z.string().min(1).max(128),
  label: z.string().max(64).default(""),
  inputPrice: Price,
  outputPrice: Price,
  sort: z.number().int().default(0),
});

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ routes: await listRoutes() });
  } catch (e) {
    return errorResponse(e);
  }
}

// 豆包语音供应商只能绑 asr 用途
async function assertKind(purpose: string, providerId: number) {
  if (purpose !== "asr" && (await getProviderKind(providerId)) === "volc_asr") throw new HttpError(400, "ROUTE_KIND_MISMATCH");
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const p = Base.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await assertKind(p.data.purpose, p.data.providerId);
    try {
      return json({ route: await createRoute(p.data as Parameters<typeof createRoute>[0]) }, { status: 201 });
    } catch (e) {
      if ((e as { code?: string })?.code === "ER_DUP_ENTRY") throw new HttpError(409, "ROUTE_EXISTS");
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
