import { gameRoute } from "@/lib/server/zjh/http";
import { endGame, viewOf } from "@/lib/server/zjh/service";

export const GET = gameRoute((user, id) => viewOf(user, id));
export const DELETE = gameRoute(async (user, id) => { await endGame(user.id, id); return { ok: true }; });
