import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { getUserModels, listModels, setUserModels } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

export const dynamic = "force-dynamic";

// 文字与视觉路由的模型并集，作为可勾选范围
async function chipModels() {
  const [text, vision] = await Promise.all([listModels("text"), listModels("vision")]);
  const seen = new Map<string, { model: string; label: string }>();
  for (const m of [...text, ...vision]) if (!seen.has(m.model)) seen.set(m.model, { model: m.model, label: m.label });
  return [...seen.values()];
}

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const models = await chipModels();
    const allowed = (await getUserModels()) ?? models.map((m) => m.model);
    return json({ models, allowed });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ allowed: z.array(z.string().min(1).max(128)).max(64) });

export async function PUT(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await setUserModels(p.data.allowed);
    return json({ allowed: await getUserModels() });
  } catch (e) {
    return errorResponse(e);
  }
}
