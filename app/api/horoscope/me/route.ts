import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { getSign, setSign } from "@/lib/server/horoscope";
import { SIGN_SLUGS } from "@/lib/horoscope/signs";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json({ sign: await getSign(user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    const { user } = await requireUser(req);
    const body = await req.json().catch(() => null);
    if (!body?.sign || !SIGN_SLUGS.includes(body.sign)) throw new HttpError(400, "UNKNOWN_SIGN");
    await setSign(user.id, body.sign);
    return json({ sign: body.sign });
  } catch (e) {
    return errorResponse(e);
  }
}
