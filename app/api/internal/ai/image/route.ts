import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayImage } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ userId: z.number().int().positive(), body: z.record(z.string(), z.unknown()) });

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json(await gatewayImage({ user, appCode }, p.data.body));
  } catch (e) {
    return errorResponse(e);
  }
}
