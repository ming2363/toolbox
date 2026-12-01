import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { createApp, listApps } from "@/lib/server/apps";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  code: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/), name: z.string().min(1).max(32), icon: z.string().min(1).max(32),
  entryUrl: z.string().min(1).max(255), widgetPath: z.string().max(255).nullable(), description: z.string().max(64).default(""), sort: z.number().int().default(0),
});

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ apps: await listApps() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    return json({ id: await createApp(p.data) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
