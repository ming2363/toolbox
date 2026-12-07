import { readToken } from "@/lib/server/auth/cookies";
import { verifySession } from "@/lib/server/auth/session";
import { EventsBody, recordEvents } from "@/lib/server/analytics";
import { errorResponse } from "@/lib/server/errors";

// 百宝箱自身客户端埋点上报；会话失效也记录（匿名），不影响页面使用
export async function POST(req: Request) {
  try {
    const p = EventsBody.safeParse(await req.json().catch(() => ({})));
    if (!p.success) return new Response(null, { status: 204 });
    const token = readToken(req);
    const userId = token ? ((await verifySession(token))?.user.id ?? null) : null;
    await recordEvents("toolbox", userId, p.data.events);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
