import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { createFeedback, listFeedback } from "@/lib/server/feedback";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireUser(req);
    return json({ feedback: await listFeedback() });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ content: z.string().min(1).max(2000) });

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    return json({ item: await createFeedback(user.id, p.data.content) });
  } catch (e) {
    return errorResponse(e);
  }
}
