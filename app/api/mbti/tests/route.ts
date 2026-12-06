import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { answers64Schema, answersSchema, createTest, kindSchema, listTests } from "@/lib/server/mbti";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json({ tests: await listTests(user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    const body = await req.json().catch(() => null);
    const kind = kindSchema.safeParse(body?.kind ?? "16");
    if (!kind.success) throw new HttpError(400, "INVALID_KIND");
    const parsed = (kind.data === "64" ? answers64Schema : answersSchema).safeParse(body?.answers);
    if (!parsed.success) throw new HttpError(400, "INVALID_ANSWERS");
    return json(await createTest(user, parsed.data, kind.data));
  } catch (e) {
    return errorResponse(e);
  }
}
