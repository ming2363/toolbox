import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayEmbed } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  userId: z.number().int().positive(),
  inputs: z.array(z.union([z.object({ text: z.string().min(1) }), z.object({ image: z.string().min(1) })])).min(1).max(16),
});

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json({ vectors: await gatewayEmbed({ user, appCode }, p.data.inputs) });
  } catch (e) {
    return errorResponse(e);
  }
}
