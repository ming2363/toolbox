import { requireAdmin } from "@/lib/server/auth/current";
import { fetchProviderModels } from "@/lib/server/ai/provider-models";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const id = Number((await params).id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "INVALID_INPUT");
    return json({ models: await fetchProviderModels(id) });
  } catch (e) {
    return errorResponse(e);
  }
}
