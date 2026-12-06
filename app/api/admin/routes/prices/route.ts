import { requireAdmin } from "@/lib/server/auth/current";
import { getOfficialPrices } from "@/lib/server/ai/official-prices";
import { errorResponse, json } from "@/lib/server/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const { at, prices } = await getOfficialPrices();
    return json({ fetchedAt: at, prices });
  } catch (e) {
    return errorResponse(e);
  }
}
