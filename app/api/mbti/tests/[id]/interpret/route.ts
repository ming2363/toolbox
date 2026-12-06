import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { interpretTest } from "@/lib/server/mbti";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireUser(req);
    const id = Number((await ctx.params).id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "INVALID_ID");
    return json({ text: await interpretTest(user, id) });
  } catch (e) {
    return errorResponse(e);
  }
}
