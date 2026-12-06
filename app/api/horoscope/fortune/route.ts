import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { getFortune, getSign } from "@/lib/server/horoscope";
import { PERIODS, SIGN_SLUGS } from "@/lib/horoscope/signs";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const url = new URL(req.url);
    const sign = url.searchParams.get("sign") ?? (await getSign(user.id));
    if (!sign || !SIGN_SLUGS.includes(sign)) throw new HttpError(400, "UNKNOWN_SIGN");
    const period = z.enum(PERIODS).safeParse(url.searchParams.get("period") ?? "today");
    if (!period.success) throw new HttpError(400, "INVALID_PERIOD");
    const r = await getFortune(sign, period.data);
    return json({ sign, period: period.data, ...r });
  } catch (e) {
    return errorResponse(e);
  }
}
