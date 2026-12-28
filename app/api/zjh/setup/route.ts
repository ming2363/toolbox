import { requireUser } from "@/lib/server/auth/current";
import { listModels } from "@/lib/server/ai/repo";
import { errorResponse, json } from "@/lib/server/errors";
import { currentGameId, listCharacters, loadConfig, stats } from "@/lib/server/zjh/service";
import { LEVEL_KEYS } from "@/lib/zjh/config";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const admin = user.role === "admin";
    const [cfg, chars, current, st] = await Promise.all([loadConfig(), listCharacters(), currentGameId(user.id), stats(user.id)]);
    return json({
      isAdmin: admin, currentGameId: current, stats: st, defaults: cfg.defaults, options: cfg.options,
      levels: LEVEL_KEYS.map((key) => ({ key, label: cfg.levels[key].label, desc: cfg.levels[key].desc })).filter((l) => admin || !cfg.levels[l.key].adminOnly),
      // 性格、打法和模型只给管理员看，普通玩家只看得到名片
      characters: chars.filter((c) => admin || c.enabled).map((c) => (admin ? c : { id: c.id, code: c.code, name: c.name, tagline: c.tagline, avatar: c.avatar, color: c.color, enabled: true })),
      models: admin ? await listModels("text") : [],
    });
  } catch (e) {
    return errorResponse(e);
  }
}
