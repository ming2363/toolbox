import { requireAdmin } from "@/lib/server/auth/current";
import { callsSummary, listCalls } from "@/lib/server/ai/ledger";
import { today } from "@/lib/server/time";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const date = new URL(req.url).searchParams.get("date") ?? today();
    return json({ summary: await callsSummary(date), calls: await listCalls(date) });
  } catch (e) {
    return errorResponse(e);
  }
}
