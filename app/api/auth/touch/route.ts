import { requireUser } from "@/lib/server/auth/current";
import { setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse } from "@/lib/server/errors";

// 页面加载时调用一次：只要会话有效就按数据库当前的过期时间重新下发 Cookie，保持 180 天滑动有效期
// （页面服务端渲染可能已经续期过数据库，这里不能再依赖 renewed 标记）
export async function POST(req: Request) {
  try {
    const ctx = await requireUser(req);
    return setSessionCookie(new Response(null, { status: 204 }), ctx.token, ctx.expiresAt);
  } catch (e) {
    return errorResponse(e);
  }
}
