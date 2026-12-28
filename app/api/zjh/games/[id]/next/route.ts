import { z } from "zod";
import { gameRoute, parseBody } from "@/lib/server/zjh/http";
import { nextHand } from "@/lib/server/zjh/service";

const Body = z.object({ handNo: z.number().int().positive() });
export const POST = gameRoute(async (user, id, req) => nextHand(user, id, (await parseBody(req, Body)).handNo));
