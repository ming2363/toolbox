import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { generateImage, getImage } from "@/lib/server/mbti";

const parseId = (raw: string) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "INVALID_ID");
  return id;
};

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireUser(req);
    const { data, mime } = await getImage(user.id, parseId((await ctx.params).id));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireUser(req);
    await generateImage(user, parseId((await ctx.params).id));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
