import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { PURPOSES, listModels } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Query = z.object({ purpose: z.enum(PURPOSES as [string, ...string[]]) });

export async function GET(req: Request) {
  try {
    await requireApp(req);
    const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) throw new HttpError(400, "INVALID_INPUT");
    return json({ models: await listModels(q.data.purpose as Parameters<typeof listModels>[0]) });
  } catch (e) {
    return errorResponse(e);
  }
}
