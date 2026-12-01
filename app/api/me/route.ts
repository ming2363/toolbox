import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { findUserById, updateNickname } from "@/lib/server/users";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { callsByUser } from "@/lib/server/ai/ledger";
import { today } from "@/lib/server/time";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json({ user, usage: { usedTokens: await usedTokensToday(user.id), limit: await userLimit(user) }, calls: await callsByUser(user.id, today()) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Patch = z.object({ nickname: z.string().trim().min(1).max(32) });

export async function PATCH(req: Request) {
  try {
    const { user } = await requireUser(req);
    const p = Patch.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await updateNickname(user.id, p.data.nickname);
    return json({ user: await findUserById(user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}
