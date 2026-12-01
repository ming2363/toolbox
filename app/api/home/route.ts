import { requireUser } from "@/lib/server/auth/current";
import { listApps } from "@/lib/server/apps";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { database } from "@/lib/server/db";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const apps = (await listApps({ forRole: user.role })).filter((a) => a.enabled);
    const [rows] = await database().query<any[]>(
      "SELECT purpose, SUM(input_tokens + output_tokens) AS tokens FROM ai_calls WHERE user_id = ? AND created_at >= CURDATE() GROUP BY purpose",
      [user.id],
    );
    return json({
      apps,
      usage: { usedTokens: await usedTokensToday(user.id), limit: await userLimit(user), byPurpose: rows.map((r) => ({ purpose: r.purpose, tokens: Number(r.tokens) })) },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
