import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, json } from "@/lib/server/errors";
import { stats } from "@/lib/server/zjh/service";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json(await stats(user.id));
  } catch (e) {
    return errorResponse(e);
  }
}
