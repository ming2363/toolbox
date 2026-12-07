import { requireAdmin } from "@/lib/server/auth/current";
import { listFeedback } from "@/lib/server/feedback";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const status = new URL(req.url).searchParams.get("status");
    return json({ feedback: await listFeedback({ status: status === "open" || status === "done" ? status : undefined, limit: 200 }) });
  } catch (e) {
    return errorResponse(e);
  }
}
