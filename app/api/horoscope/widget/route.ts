import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, json } from "@/lib/server/errors";
import { widgetData } from "@/lib/server/horoscope";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json(await widgetData(user));
  } catch (e) {
    return errorResponse(e);
  }
}
