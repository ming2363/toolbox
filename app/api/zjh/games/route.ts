import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, json } from "@/lib/server/errors";
import { parseBody } from "@/lib/server/zjh/http";
import { createGame, newGameSchema, viewOf } from "@/lib/server/zjh/service";

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    const id = await createGame(user, await parseBody(req, newGameSchema));
    return json(await viewOf(user, id));
  } catch (e) {
    return errorResponse(e);
  }
}
