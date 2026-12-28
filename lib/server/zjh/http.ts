import type { z } from "zod";
import { requireUser } from "../auth/current";
import { errorResponse, HttpError, json } from "../errors";
import type { UserRow } from "../users";

type Ctx = { params: Promise<{ id: string }> };

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) throw new HttpError(400, "INVALID_INPUT");
  return p.data;
}

// 牌局接口的统一外壳：校验登录和牌局编号，统一转错误
export const gameRoute = (fn: (user: UserRow, id: number, req: Request) => Promise<unknown>) => async (req: Request, ctx: Ctx) => {
  try {
    const { user } = await requireUser(req);
    const raw = (await ctx.params).id, id = Number(raw);
    if (!/^\d{1,15}$/.test(raw) || id <= 0) throw new HttpError(400, "INVALID_ID");
    return json(await fn(user, id, req));
  } catch (e) {
    return errorResponse(e);
  }
};
