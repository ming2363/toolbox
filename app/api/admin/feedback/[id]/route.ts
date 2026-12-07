import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { setFeedbackStatus } from "@/lib/server/feedback";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ status: z.enum(["open", "done"]) });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const { id } = await ctx.params;
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await setFeedbackStatus(Number(id), p.data.status);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
