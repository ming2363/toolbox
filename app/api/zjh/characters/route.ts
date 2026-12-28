import { requireAdmin } from "@/lib/server/auth/current";
import { listModels } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";
import { parseBody } from "@/lib/server/zjh/http";
import { characterSchema, listCharacters, saveCharacter } from "@/lib/server/zjh/service";

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const c = await parseBody(req, characterSchema);
    if (!(await listModels("text")).some((m) => m.model === c.model)) throw new HttpError(400, "MODEL_NOT_ALLOWED", "这个模型没有接入网关");
    await saveCharacter(c);
    return json({ characters: await listCharacters() });
  } catch (e) {
    return errorResponse(e);
  }
}
