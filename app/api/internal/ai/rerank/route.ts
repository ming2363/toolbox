import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayRerank } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ userId: z.number().int().positive(), query: z.string().min(1), documents: z.array(z.string()).min(1).max(100), topN: z.number().int().positive().max(20).default(5) });

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json({ results: await gatewayRerank({ user, appCode }, p.data.query, p.data.documents, p.data.topN) });
  } catch (e) {
    return errorResponse(e);
  }
}
