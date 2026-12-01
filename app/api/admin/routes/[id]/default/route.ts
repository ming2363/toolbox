import { requireAdmin } from "@/lib/server/auth/current";
import { setDefaultRoute } from "@/lib/server/ai/repo";
import { errorResponse } from "@/lib/server/errors";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    await setDefaultRoute(Number((await params).id));
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
