import { z } from "zod";
import { gameRoute, parseBody } from "@/lib/server/zjh/http";
import { step } from "@/lib/server/zjh/service";

const Body = z.object({ fast: z.boolean().optional() });
export const POST = gameRoute(async (user, id, req) => step(user, id, await parseBody(req, Body)));
