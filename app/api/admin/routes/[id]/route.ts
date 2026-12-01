import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { database } from "@/lib/server/db";
import { deleteRoute, getProviderKind, updateRoute } from "@/lib/server/ai/repo";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Patch = z.object({
  providerId: z.number().int().positive().optional(),
  model: z.string().min(1).max(128).optional(),
  label: z.string().max(64).optional(),
  inputPrice: z.number().nonnegative().optional(),
  outputPrice: z.number().nonnegative().optional(),
  sort: z.number().int().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const p = Patch.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const id = Number((await params).id);
    if (p.data.providerId !== undefined) {
      const [[row]] = await database().query<any[]>("SELECT purpose FROM ai_routes WHERE id = ?", [id]);
      if (!row) throw new HttpError(404, "NOT_FOUND");
      if (row.purpose !== "asr" && (await getProviderKind(p.data.providerId)) === "volc_asr") throw new HttpError(400, "ROUTE_KIND_MISMATCH");
    }
    try {
      await updateRoute(id, p.data);
    } catch (e) {
      if ((e as { code?: string })?.code === "ER_DUP_ENTRY") throw new HttpError(409, "ROUTE_EXISTS");
      throw e;
    }
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    await deleteRoute(Number((await params).id));
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
