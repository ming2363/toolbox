import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { PURPOSES, getUserModels, listModels } from "@/lib/server/ai/repo";
import { findUserById } from "@/lib/server/users";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Query = z.object({ purpose: z.enum(PURPOSES as [string, ...string[]]), userId: z.coerce.number().int().positive().optional() });

export async function GET(req: Request) {
  try {
    await requireApp(req);
    const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!q.success) throw new HttpError(400, "INVALID_INPUT");
    const purpose = q.data.purpose as Parameters<typeof listModels>[0];
    let models = await listModels(purpose);
    // 带 userId 时按普通用户白名单过滤，子应用据此只展示可选模型
    if (q.data.userId && (purpose === "text" || purpose === "vision" || purpose === "search")) {
      const user = await findUserById(q.data.userId);
      if (user && user.role !== "admin") {
        const list = await getUserModels();
        if (list !== null) models = models.filter((m) => list.includes(m.model));
      }
    }
    return json({ models });
  } catch (e) {
    return errorResponse(e);
  }
}
