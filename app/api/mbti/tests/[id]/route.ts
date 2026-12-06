import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { deleteTest, getTest } from "@/lib/server/mbti";

const parseId = (raw: string) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "INVALID_ID");
  return id;
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireUser(req);
    return json(await getTest(user.id, parseId((await ctx.params).id)));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireUser(req);
    await deleteTest(user.id, parseId((await ctx.params).id));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
