import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { providerBoundToNonAsr, updateProvider } from "@/lib/server/ai/repo";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({
  name: z.string().min(1).max(64).optional(),
  kind: z.enum(["openai", "volc_asr"]).optional(),
  baseUrl: z.string().url().optional(),
  apiKey: z.string().optional(),
  models: z.array(z.string().min(1)).min(1).optional(),
  enabled: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    // 改成豆包语音前确认没被其他用途的路由使用
    const id = Number((await params).id);
    if (p.data.kind === "volc_asr" && (await providerBoundToNonAsr(id))) throw new HttpError(400, "ROUTE_KIND_MISMATCH");
    await updateProvider(id, { ...p.data, apiKey: p.data.apiKey || undefined });
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
