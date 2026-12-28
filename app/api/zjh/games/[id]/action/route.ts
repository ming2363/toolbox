import { gameRoute, parseBody } from "@/lib/server/zjh/http";
import { actionSchema, playerAct } from "@/lib/server/zjh/service";

export const POST = gameRoute(async (user, id, req) => playerAct(user, id, await parseBody(req, actionSchema)));
