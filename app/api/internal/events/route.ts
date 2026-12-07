import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { EventsBody, recordEvents } from "@/lib/server/analytics";
import { errorResponse } from "@/lib/server/errors";

const Body = z.object({ userId: z.number().int().positive().nullable(), events: EventsBody.shape.events });

// 健康小助手/知命服务端转发埋点：应用凭证鉴权
export async function POST(req: Request) {
  try {
    const app = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) return new Response(null, { status: 204 });
    await recordEvents(app, p.data.userId, p.data.events);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
