import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayAsr } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const MAX_BYTES = 5 * 1024 * 1024; // 单段语音不超过 5MB

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const form = await req.formData();
    const userId = Number(form.get("userId"));
    const file = form.get("file");
    if (!userId || !(file instanceof Blob) || file.size === 0 || file.size > MAX_BYTES) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json({ text: await gatewayAsr({ user, appCode }, file, (file as File).name || "voice.webm") });
  } catch (e) {
    return errorResponse(e);
  }
}
