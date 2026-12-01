import { requireAdmin } from "@/lib/server/auth/current";
import { resetAppSecret } from "@/lib/server/apps";
import { errorResponse, json } from "@/lib/server/errors";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    return json({ secret: await resetAppSecret(Number((await params).id)) });
  } catch (e) {
    return errorResponse(e);
  }
}
