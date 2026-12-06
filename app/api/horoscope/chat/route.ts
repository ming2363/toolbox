import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError } from "@/lib/server/errors";
import { askStream } from "@/lib/server/horoscope";
import { PERIODS } from "@/lib/horoscope/signs";

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    const body = await req.json().catch(() => null);
    const question = z.string().trim().min(1).max(500).safeParse(body?.question);
    if (!question.success) throw new HttpError(400, "INVALID_QUESTION");
    const period = z.enum(PERIODS).safeParse(body?.period ?? "today");
    if (!period.success) throw new HttpError(400, "INVALID_PERIOD");
    const { stream } = await askStream(user, question.data, period.data);
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
