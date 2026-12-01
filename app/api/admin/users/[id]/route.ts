import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { updateUserByAdmin } from "@/lib/server/users";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({
  role: z.enum(["admin", "user"]).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  dailyTokenLimit: z.number().int().nonnegative().nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireAdmin(req);
    const id = Number((await params).id);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success || !id) throw new HttpError(400, "INVALID_INPUT");
    if (id === user.id && (p.data.role || p.data.status)) throw new HttpError(400, "CANNOT_CHANGE_SELF");
    await updateUserByAdmin(id, p.data);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
