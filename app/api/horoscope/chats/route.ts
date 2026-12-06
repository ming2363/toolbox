import { requireUser } from "@/lib/server/auth/current";
import { errorResponse, json } from "@/lib/server/errors";
import { clearChats, listChats } from "@/lib/server/horoscope";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json({ messages: await listChats(user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const { user } = await requireUser(req);
    await clearChats(user.id);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
