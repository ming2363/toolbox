import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { updateApp } from "@/lib/server/apps";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({
  name: z.string().min(1).max(32).optional(), icon: z.string().max(32).optional(), entryUrl: z.string().max(255).optional(),
  widgetPath: z.string().max(255).nullable().optional(), description: z.string().max(64).optional(), sort: z.number().int().optional(),
  enabled: z.boolean().optional(), visibleRole: z.enum(["all", "admin"]).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await updateApp(Number((await params).id), p.data);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
