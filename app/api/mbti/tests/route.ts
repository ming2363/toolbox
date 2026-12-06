import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { answersSchema, createTest, listTests } from "@/lib/server/mbti";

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
    const parsed = answersSchema.safeParse(body?.answers);
    if (!parsed.success) throw new HttpError(400, "INVALID_ANSWERS");
    return json(await createTest(user, parsed.data));
  } catch (e) {
    return errorResponse(e);
  }
}
