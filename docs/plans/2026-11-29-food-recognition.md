# 拍照识别升级（公共食物库 + 流式识别 + 模型选择 + 一定出结果）实现计划

**目标**：拍照或文字记一餐时，食物认得对、克数估得准、营养值有据可查；提交后立刻看到模型的观察过程，不干等；识别和问答一定给出结果；用户可以在不显眼的地方换模型。

**前提**：以下四份全部完成后再开始。本计划改到的 `gateway.ts`、`quota.ts`、`repo.ts`、`meal.ts`、`MealClient.tsx`、`AskClient.tsx`、`run.ts` 在前面几份里都有改动，以改完后的代码为基础。
- `docs/plans/2026-11-29-review-fixes.md`（34 条）
- `docs/plans/2026-11-29-review-fixes-2.md`（11 条）
- `docs/plans/2026-11-29-newapi.md`（7 个任务）
- `docs/plans/2026-11-30-review-fixes-3.md`（8 条；其中第 6 条的两处接口类型校验，任务 1 重写路由时要保留）

**范围**：只做本机能完成的代码改动和用假模型服务的本机联调。真实模型联调等服务器部署好以后再做（见文末「下一轮」）。

**设计依据**（已按本计划更新，实现时不用再改，除非与实现不符）：
- 健康小助手 `docs/01-system-design.md` 4.1–4.6 节、5.6 节、6 节「记一餐」、8 节、9 节
- 百宝箱 `docs/01-system-design.md` 3.1 节「AI 调用」、3.3 节
- 百宝箱 `docs/DEPLOY.md`「new-api」一节
- 食物库数据说明 `health-assistant/foodlib/README.md`

**项目简称与根目录**：
- TB = `/Users/zhangming/Documents/workspace/personal/toolbox`
- HA = `/Users/zhangming/Documents/workspace/personal/health-assistant`

**食物库数据已经准备好**，在 `HA/foodlib/`：`foods.jsonl`（24,745 条，其中中式菜品 `cn_dish` 346 道，统一字段见 README）、`portions_cn.json`（中式常见份量）、`build.py` 和 `raw/`（原始文件与生成脚本，本计划不用动）。不要改 `foods.jsonl` 和 `raw/` 里的内容。

## 执行规则

- 按任务顺序做。能写测试的先写测试（先失败后通过），每个任务完成后跑所在项目的 `pnpm test`、`pnpm typecheck`，通过后把任务标题的 `[ ]` 改成 `[x]`。
- 实现与本计划一致。本轮不停下来问：计划里写了「停下来问」的地方按该处给出的默认做法继续；确有更好的做法，仍按计划做，把建议写进汇报；无法照做时，选最接近计划的做法继续，在汇报里写明原因。
- 禁止执行 git add、git commit、git push 及其他写入 Git 历史的操作。
- 不新增、不升级依赖。
- 不把任何真实 Key、密码写进代码、测试、文档或聊天。需要测试账号时用 `POST /api/auth/register` 自己建，密码随机生成，不写进任何文件。
- 界面文案、代码注释用简体中文；界面不写预告流程或解释后果的说明小字，空状态只写事实；不用 emoji；健康小助手界面不出现「小米」「米家」「截图」字样。
- 界面验收宽度：375、768、1024、1280、1440，每个宽度都不能出现横向滚动、文字一字一行或元素重叠。

---

## [x] 任务 1（TB）：一个用途配多个模型

**数据库**：新建 `db/migrations/004_multi_model_routes.sql`

```sql
ALTER TABLE ai_routes
  DROP PRIMARY KEY,
  ADD COLUMN id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST,
  MODIFY purpose ENUM('text','vision','search','embedding','rerank','asr','image') NOT NULL,
  ADD COLUMN label VARCHAR(64) NOT NULL DEFAULT '' AFTER model,
  ADD COLUMN is_default TINYINT(1) NOT NULL DEFAULT 0 AFTER label,
  ADD COLUMN sort INT NOT NULL DEFAULT 0 AFTER is_default,
  ADD UNIQUE KEY uk_purpose_model (purpose, model);
-- 老数据每个用途只有一行，直接设为默认
UPDATE ai_routes SET is_default = 1, label = model;
ALTER TABLE ai_calls ADD COLUMN over_quota TINYINT(1) NOT NULL DEFAULT 0 AFTER status;
```

迁移前先看一眼本机 `ai_routes` 的实际结构（`SHOW CREATE TABLE ai_routes`），`purpose` 的 ENUM 以本机现有值为准再加 `search`，不能丢掉已有的值。

**`lib/server/ai/repo.ts`**
- `Purpose` 加 `"search"`，`PURPOSES` 里放在 `text` 后面。
- `RouteView` 改为 `{ id, purpose, providerId, providerName, model, label, isDefault, sort, inputPrice, outputPrice }`。
- `listRoutes()` 按 `purpose, is_default DESC, sort, id` 排序。
- 删掉 `upsertRoute`，换成：
  - `createRoute(r)`：同一用途的第一个模型自动设为默认；
  - `updateRoute(id, patch)`：可改供应商、模型、显示名、单价、排序；
  - `deleteRoute(id)`：删的是默认模型时，把同用途 `sort, id` 最小的那个设为默认；
  - `setDefaultRoute(id)`：事务里先把同用途全部置 0，再把这一行置 1。
- 新增 `resolveTargets(purpose, model?)`，返回有序数组，网关按顺序尝试：

```ts
export type Target = Awaited<ReturnType<typeof toTarget>>;
// 顺序：指定的模型 → 默认模型 → 其余按 sort、id；去重；只取启用的供应商
export async function resolveTargets(purpose: Purpose, model?: string) {
  const [rows] = await database().query<any[]>(
    `SELECT r.provider_id, p.kind, p.base_url, p.api_key_enc, r.model, r.label, r.is_default, r.input_price, r.output_price
       FROM ai_routes r JOIN ai_providers p ON p.id = r.provider_id
      WHERE r.purpose = ? AND p.enabled = 1
      ORDER BY r.is_default DESC, r.sort, r.id`,
    [purpose],
  );
  if (!rows.length) throw new HttpError(503, "ROUTE_NOT_CONFIGURED");
  if (model && !rows.some((r) => r.model === model)) throw new HttpError(400, "MODEL_NOT_ALLOWED");
  const ordered = model ? [rows.find((r) => r.model === model), ...rows.filter((r) => r.model !== model)] : rows;
  return ordered.map(toTarget);
}
```

  `toTarget` 把一行转成现在 `resolveRoute` 返回的结构（解密 Key 等）。`resolveRoute(purpose)` 保留，改为返回 `resolveTargets(purpose)[0]`，给还没改的调用方用。
- 新增 `listModels(purpose)`：返回 `{ model, label, isDefault }[]`，不含 Key。

**后台接口**：找到现在保存路由的接口（`upsertRoute` 的调用方），改成：
- `GET /api/admin/routes`：列表；
- `POST /api/admin/routes`：新增，Zod 校验 `purpose`、`providerId`、`model`（1–128）、`label`（0–64，空时用模型名）、`inputPrice`、`outputPrice`、`sort`；
- `PATCH /api/admin/routes/[id]`、`DELETE /api/admin/routes/[id]`；
- `POST /api/admin/routes/[id]/default`：设为默认。
- 原有「`volc_asr` 供应商只能绑 `asr`」的校验在新增和修改时都做。同用途同模型重复时返回 409 `ROUTE_EXISTS`。

**后台界面** `app/admin/ai/AiClient.tsx` 的路由部分：
- 每个用途一组，组内列出该用途的模型：显示名、模型名（小字）、供应商、单价、「默认」标记；
- 每行操作：设为默认、编辑、删除；每组末尾「添加模型」；
- 用途显示名：看图识别、文字、联网查询、向量、精排、语音转文字、生图；
- 单价单位沿用现在的规则（生图元/张、语音元/小时、其余元/百万 Token）。

**内部接口**：新建 `app/api/internal/ai/models/route.ts`

```ts
// GET /api/internal/ai/models?purpose=vision → { models: [{ model, label, isDefault }] }
// 凭证校验同其他 internal 接口（requireApp）；purpose 不合法返回 400；该用途没配模型返回 { models: [] }
```

**测试**：迁移后老路由变成默认；`createRoute` 第一个自动默认；`setDefaultRoute` 后同用途只有一个默认；删默认后自动选下一个；`resolveTargets` 的顺序（指定 / 不指定）、未配置 503、模型不在列表 400；`/api/internal/ai/models` 返回不含 Key。

## [x] 任务 2（TB）：指定模型、自动换模型、软额度

**`lib/server/ai/quota.ts`**

```ts
// 只有全站费用上限会拦截；个人额度超了照常放行，返回 overQuota 供记账标记
export async function checkQuota(user: Pick<UserRow, "id" | "role" | "daily_token_limit">): Promise<{ overQuota: boolean }> {
  if (user.role === "admin") return { overQuota: false };
  if ((await costToday()) >= (await getSetting("global_daily_cost_cap"))) throw new HttpError(429, "GLOBAL_BUDGET_EXCEEDED");
  const limit = await userLimit(user);
  return { overQuota: limit != null && (await usedTokensToday(user.id)) >= limit };
}
```

删除 `assertQuota`，调用方全部改用 `checkQuota`。`USER_QUOTA_EXCEEDED` 不再出现（全局搜一遍，包括健康小助手和知命里对这个错误码的处理，改成按 `GLOBAL_BUDGET_EXCEEDED` 或删掉）。

**`lib/server/ai/ledger.ts`**：`recordCall` 增加 `overQuota: boolean`，写 `over_quota` 列。

**`lib/server/ai/gateway.ts`**：`run` 改为按 `resolveTargets` 依次尝试。

```ts
// 可以换模型重试的错误：超时、连不上、上游 5xx、上游 429；请求本身有问题（4xx）不换
export function isRetryable(e: unknown): boolean {
  return e instanceof HttpError && (e.code === "UPSTREAM_TIMEOUT" || e.code === "UPSTREAM_ERROR" || e.code === "UPSTREAM_RATE_LIMITED");
}

async function run<T>(ctx: Ctx, purpose: Purpose, model: string | undefined, call: (t: Target) => Promise<T & { inputTokens: number; outputTokens: number }>) {
  const { overQuota } = await checkQuota(ctx.user);
  const targets = await resolveTargets(purpose, model);
  let last: unknown;
  for (const t of targets) {
    const started = Date.now();
    try {
      const out = await call(t);
      await recordCall({ ...base(ctx, purpose, t, overQuota), inputTokens: out.inputTokens, outputTokens: out.outputTokens, cost: costOf(out.inputTokens, out.outputTokens, t.inputPrice, t.outputPrice), durationMs: Date.now() - started, status: "ok" });
      return { ...out, model: t.model };
    } catch (e) {
      await recordCall({ ...base(ctx, purpose, t, overQuota), inputTokens: 0, outputTokens: 0, cost: 0, durationMs: Date.now() - started, status: e instanceof HttpError && e.code === "UPSTREAM_TIMEOUT" ? "timeout" : "error" });
      last = e;
      if (!isRetryable(e)) throw e;
    }
  }
  throw last;
}
```

- `upstream.ts`：上游返回 429 时抛 `HttpError(502, "UPSTREAM_RATE_LIMITED")`（不要用 429，429 留给全站上限）；其余保持。
- `gatewayChat`、`gatewayEmbed`、`gatewayRerank`、`gatewayAsr`、`gatewayImage` 都走新的 `run`，`gatewayChat` 和 `gatewayImage` 增加可选 `model` 参数。生图、语音的单价口径不变。
- `gatewayChatStream`：按同样顺序尝试，只有 `chatStream(t, body)` 本身失败（还没拿到响应体）时换下一个；拿到流以后不再换。返回 `{ stream, model }`。
- `app/api/internal/ai/chat/route.ts`：
  - `purpose` 改为 `z.enum(["text", "vision", "search"])`，加 `model: z.string().min(1).max(128).optional()`；
  - 非流式响应加 `model` 字段；流式响应加响应头 `x-ai-model`。

**后台用户列表**：当日用量超过该用户上限时，用量数字用红色（`--danger` 或现有的错误色），不加说明文字。

**测试**：
- 个人超额仍返回结果，账本 `over_quota=1`；全站上限时 429；管理员不受影响。
- 第一个模型超时、第二个成功：返回第二个的 `model`，账本两条（timeout + ok）。
- 第一个返回 400 一类请求错误：不换模型，直接返回错误。
- 指定模型时先试指定的。
- 流式：第一个连不上时用第二个；响应头带实际模型。

## [x] 任务 3（HA）：公共食物库入库与检索

**数据库**：新建 `db/migrations/004_foodlib.sql`

```sql
CREATE TABLE foods (
  id VARCHAR(40) PRIMARY KEY,
  source VARCHAR(16) NOT NULL,
  code VARCHAR(24) NOT NULL,
  name VARCHAR(255) NOT NULL,
  name_zh VARCHAR(128) NULL,
  name_en VARCHAR(255) NULL,
  aliases JSON NULL,
  category VARCHAR(64) NULL,
  kind ENUM('food','dish') NOT NULL,
  kcal DECIMAL(6,1) NOT NULL,
  protein DECIMAL(5,1) NOT NULL,
  fat DECIMAL(5,1) NOT NULL,
  carb DECIMAL(5,1) NOT NULL,
  fiber DECIMAL(5,1) NULL,
  sodium DECIMAL(8,1) NULL,
  edible_pct DECIMAL(4,1) NULL,
  portions JSON NULL,
  recipe JSON NULL,
  search_text TEXT NOT NULL,
  FULLTEXT KEY ft_search (search_text) WITH PARSER ngram
) ENGINE=InnoDB;

ALTER TABLE meals
  ADD COLUMN more_photos JSON NULL AFTER photo_path,
  ADD COLUMN recognize_log JSON NULL AFTER fail_reason;

ALTER TABLE meal_items
  MODIFY source ENUM('ai','dish','manual','food') NOT NULL,
  ADD COLUMN food_id VARCHAR(40) NULL AFTER dish_id,
  ADD COLUMN basis ENUM('dish','food','compose','web','model','manual') NULL AFTER food_id,
  ADD COLUMN grams_basis VARCHAR(64) NULL AFTER basis;
```

导入前先跑一遍 `foods.jsonl` 统计各字段最大长度（`name`、`name_en`、`category`、`code`），超过上面列宽时，把该列宽度调大到最大长度向上取整到 64 的倍数，在汇报里写明。

**导入脚本** `scripts/foodlib-import.mjs`，`package.json` 加 `"foodlib:import": "node --env-file=.env scripts/foodlib-import.mjs"`：
- 逐行读 `foodlib/foods.jsonl`（`recipe` 字段原样存入 `recipe` 列），`search_text` = `name`、`nameZh`、`nameEn`、`aliases` 去重后用空格连接；
- 事务里 `DELETE FROM foods` 后每 500 条一批插入；完成后打印条数；
- 重复执行结果一样。

**份量参照** `lib/server/foods/portions.ts`：

```ts
import data from "@/foodlib/portions_cn.json"; // tsconfig 需开 resolveJsonModule；不行就改成启动时 fs 读取
export type Portion = { label: string; grams: number };
// 按名称命中 portions_cn.json 的第一条（含 keywords 任一、且不含 exclude 任一）
export function cnPortions(name: string): Portion[] { /* … */ }
// 确认页用：库条目自带份量在前、中式份量在后，按克数去重，最多 4 个
export function mergePortions(fromFood: Portion[] | null, name: string): Portion[] { /* … */ }
```

**检索** `lib/server/foods/search.ts` 与 `lib/server/foods/rank.ts`：
- SQL 只负责召回：`MATCH(search_text) AGAINST(? IN NATURAL LANGUAGE MODE)` 取前 50 条，带上得分；关键词只有 1 个字时（ngram 切词最短 2 个字，单字搜不到），改用 `name LIKE ? OR name_zh LIKE ?` 召回前 50 条，得分记 1。
- 排序在 `rank.ts` 的纯函数里做，便于测试：

```ts
export type FoodRow = { id: string; source: string; name: string; nameZh: string | null; nameEn: string | null; kind: "food" | "dish"; score: number };
const CN = new Set(["cn_dish", "cn_fct6", "tw_fda", "sg_hawker"]);
const hasCjk = (s: string) => /[一-鿿]/.test(s);
// 分数越大越靠前：完全同名 > 名称以关键词开头 > 全文得分；中文关键词时中文来源加分；想找成品菜时 dish 加分；名称越短越好
export function rankFoods(q: string, rows: FoodRow[], opts: { preferDish?: boolean } = {}): FoodRow[] {
  const key = q.trim().toLowerCase();
  const max = Math.max(...rows.map((r) => r.score), 1);
  const value = (r: FoodRow) => {
    const names = [r.nameZh, r.name, r.nameEn].filter(Boolean).map((n) => n!.toLowerCase());
    return (names.some((n) => n === key) ? 100 : 0)
      + (names.some((n) => n.startsWith(key)) ? 40 : 0)
      + (r.score / max) * 30
      + (hasCjk(key) && CN.has(r.source) ? 10 : 0)
      + (opts.preferDish && r.kind === "dish" ? 8 : 0)
      - Math.min((r.nameZh ?? r.name).length, 60) * 0.1;
  };
  return [...rows].sort((a, b) => value(b) - value(a));
}
```

- `searchFoods(q, { limit, preferDish })`：召回 → 排序 → 取前 `limit` 条，返回 `{ id, source, sourceLabel, name, nameZh, nameEn, kind, kcal, protein, fat, carb, portions }`。`sourceLabel` 对照表：

| source | sourceLabel |
|---|---|
| cn_dish | 中式菜谱计算 |
| cn_fct6 | 中国食物成分表 |
| tw_fda | 台湾食品成分库 |
| sg_hawker | 新马常见餐 |
| us_fndds / us_sr / us_foundation | 美国食物库 |
| jp_mext | 日本食品成分表 |
| uk_cofid | 英国食物成分库 |
| au_afcd | 澳大利亚食物库 |

- 显示名：`nameZh ?? name`。
- 接口 `GET /api/foods/search?q=&limit=20`：需要登录；`q` 1–40 字；返回列表。

**测试**：
- `rankFoods`：「宫保鸡丁」第一条是 `cn_dish:宫保鸡丁`；「米饭」时「米饭（蒸，代表值）」排在「糯米饭团」前；「Kung pao chicken」能排出 `us_fndds` 的那条；`preferDish` 生效；
- `cnPortions`：「米饭」命中小碗/中碗/大碗；「蛋炒饭」不命中米饭那条、命中炒饭那条；「番茄炒蛋」命中「炒」那条而不是鸡蛋那条（鸡蛋那条的 exclude 有「炒」）；
- 导入后（测试库）检索「椰浆饭」「馒头」「粥」（单字）都有结果。

## [x] 任务 4（HA）：识别流程后端

本任务替换现有 `lib/server/recognize/meal.ts` 的单次调用，保留我的菜品候选逻辑（向量召回，没有向量时取使用次数前 30 道菜名，见 new-api 计划任务 5）。

**网关客户端** `lib/server/toolbox.ts`：
- `ChatReq` 的 `purpose` 加 `"search"`，加 `model?: string`；请求体带上 `model`。
- `aiChat` 返回值加 `model`；`aiChatStream` 返回 `{ stream, model }`（读响应头 `x-ai-model`）。
- 新增 `aiModels(purpose)`：调 `/api/internal/ai/models`，结果缓存 5 分钟；出错返回空数组。
- 429 只剩 `GLOBAL_BUDGET_EXCEEDED`。

**新文件**（都放在 `lib/server/recognize/`）：

1. `prompts.ts`：第 1 轮系统提示词、第 2 轮提示词、修 JSON 提示词、联网查询提示词。第 1 轮系统提示词开头保留「你是营养师」，第 2 轮提示词开头写「请为每种食物选定数据来源」（本机假模型服务按这两句识别，第 2 轮的消息里也带着第 1 轮的对话，所以假服务要先判断第 2 轮那句）；内容按设计文档 4.2 节「第 1 轮」的要点写，输出格式写死：先观察文字，再单独一行 `<<<JSON>>>`，再 JSON。第 1 轮用户消息里带：
   - 常见份量参照：`portions_cn.json` 每条取第一个关键词和各份量，拼成一行一条；
   - 我的菜品候选（编号: 菜名）；
   - 用户补充文字；
   - 照片（多张时写明「同一餐的第 N 张，角度不同，不要重复计算」）。

2. `split.ts`：流式切分观察文字和 JSON。

```ts
export const MARK = "<<<JSON>>>";
// 逐块喂入模型输出；标记之前的文字作为观察文字实时吐出，标记之后的累积为 JSON 文本。
// 标记可能被拆在两块之间：末尾可能是标记前缀的部分先扣住不吐。
// 模型没写标记、直接写了 JSON：遇到第一个 `{"items"` 时从那里切开。
export function createSplitter() {
  let buf = "", inJson = false, json = "";
  return {
    push(chunk: string): string { /* 返回本次可以显示的观察文字 */ },
    end(): { thought: string; json: string } { /* 收尾：把扣住的文字吐出；返回完整观察文字和 JSON 文本 */ },
  };
}
```

3. `fix.ts`：数值修正，只修不判失败（设计文档 4.2 节「数值校验」）。

```ts
export type Per100 = { kcal: number; protein: number; carb: number; fat: number };
export function fixPer100(v: Partial<Per100>, basis: Basis): Per100 {
  const c = (x: unknown, max: number) => Math.min(Math.max(Number.isFinite(Number(x)) ? Number(x) : 0, 0), max);
  let protein = c(v.protein, 100), carb = c(v.carb, 100), fat = c(v.fat, 100);
  const sum = protein + carb + fat;
  if (sum > 100) { const k = 100 / sum; protein *= k; carb *= k; fat *= k; }
  let kcal = c(v.kcal, 900);
  const byMacro = protein * 4 + carb * 4 + fat * 9;
  if (basis === "model" && (kcal === 0 || Math.abs(byMacro - kcal) > kcal * 0.4)) kcal = Math.min(byMacro, 900);
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { kcal: r1(kcal), protein: r1(protein), carb: r1(carb), fat: r1(fat) };
}
export function fixGrams(g: unknown, portions: { grams: number }[]): number {
  const n = Math.round(Number(g));
  if (Number.isFinite(n) && n >= 1) return Math.min(n, 3000);
  return Math.round(portions[0]?.grams ?? 100);
}
```

4. `compose.ts`：配料求和。

```ts
// parts 的克数是配料可食部分；返回成菜每 100 克的营养（按配料总克数折算）
export function composePer100(parts: Array<{ grams: number; per100: Per100 }>): Per100 | null {
  const total = parts.reduce((s, p) => s + p.grams, 0);
  if (total <= 0) return null;
  const sum = (k: keyof Per100) => parts.reduce((s, p) => s + p.per100[k] * p.grams / 100, 0) / total * 100;
  return { kcal: sum("kcal"), protein: sum("protein"), carb: sum("carb"), fat: sum("fat") };
}
```

5. `choose.ts`：第 2 轮选择结果的校验和落地。

```ts
// 输入：第 1 轮清单、每项的候选（食物库 + 我的菜品）、模型的选择 JSON
// 输出：每项最终的 per100、basis、foodId、dishId、basisLabel、portions
// 规则：foodId / dishId 不在该项候选里 → 退回 model；compose 的 parts 任何一个 foodId 不在候选里就丢掉这个 part，
//      全部丢光退回 model；use=search 先标记，由 pipeline 决定是否联网
export function applyChoices(items: Round1Item[], cands: Candidates[], choice: unknown): Resolved[] { /* … */ }
```

   `basisLabel`：`dish` →「我的菜品」，`food` → 该条的 `sourceLabel`，`compose` →「按配料计算」，`web` →「联网查询」，`model` →「估算」。

6. `pipeline.ts`：把各步串起来，每步通过 `emit` 发事件，并把过程写进 `meals.recognize_log`。

```ts
export type RecognizeEvent =
  | { type: "stage"; key: "look" | "match" | "calc"; state: "start" | "done"; ms?: number }
  | { type: "thought"; text: string }                       // 观察文字增量
  | { type: "items"; items: DraftItem[] }                   // 整个清单（第 1 轮后一次，最终一次）
  | { type: "matches"; refs: Array<{ index: number; label: string }> } // 例如「米饭（蒸，代表值）· 中国食物成分表」
  | { type: "done"; status: "pending_confirm" | "failed"; failReason?: "UNAVAILABLE" | "BUDGET" };

export type DraftItem = {
  name: string; grams: number; kcalPer100g: number; proteinPer100g: number; carbPer100g: number; fatPer100g: number;
  source: "ai" | "dish"; dishId: number | null; foodId: string | null;
  basis: "dish" | "food" | "compose" | "web" | "model"; basisLabel: string; gramsBasis: string | null;
  portions: Array<{ label: string; grams: number }>; ingredients: Array<{ name: string; grams: number }>; confidence: number;
};

export async function runRecognition(userId: number, mealId: number, input: { photos: string[]; text: string | null; model?: string }, emit: (e: RecognizeEvent) => void): Promise<void>;
```

   步骤：
   - **看图**：`stage look start` → 流式调用（`purpose` 有图为 `vision`、纯文字为 `text`，`extra: { enable_thinking: false }`，`maxTokens: 1500`），观察文字通过 `thought` 实时发出；结束后解析 JSON（用 Zod 校验结构，只要求 `items` 是数组、每项有 `name`；`nameEn`、`kind`、`ingredients`、`gramsBasis`、`confidence`、`dishId` 都可缺省，`kind` 缺省按 `food`；数值交给 `fixPer100`/`fixGrams` 修正，不因数值越界判失败）。
     - JSON 不合法：非流式调一次，消息 = 原对话 + 原输出 + 修 JSON 提示词，`responseFormat: "json"`；
     - 清单为空：带「即使看不清，也必须给出最可能的食物和克数」再来一次；
     - 仍不行：用 `aiModels(purpose)` 里下一个没试过的模型从头再做，总共最多 3 个模型；
     - 成功后发 `items`（basis 全为 `model`，或命中我的菜品的为 `dish`）和 `stage look done`。
   - **查食物库**：`stage match start` → 每项用 `name`、`nameEn` 各检索（`preferDish: kind === "dish"`），合并去重取前 6；`dish` 的每种配料检索取前 3；同时查我的菜品同名或包含关系的菜。发 `matches`（每项最好的一条）→ `stage match done`。检索出错时这一项没有候选，继续。
   - **算营养**：`stage calc start` → 非流式调用，消息 = 第 1 轮完整对话 + 第 1 轮输出 + 候选清单（每条：编号、显示名、来源、每 100 克四项、常见份量前 2 个）+ 选择要求（`responseFormat: "json"`，`maxTokens: 800`，模型与第 1 轮实际用的相同；要求里写明：成品菜在候选里有中式菜品库 `cn_dish` 的同名或同类菜时优先选它，没有才用 `compose`）。用 `applyChoices` 落地；`use=search` 的项在 `aiModels("search")` 非空时并发（最多 3 个）调 `purpose: "search"` 查询，结果经 `fixPer100(…, "web")`，失败退回 `model`。出任何错都跳过这一步，用第 1 轮的值。最后发 `items` 和 `stage calc done`。
   - 写库：`meal_items` 不在这里写（确认时才写）；`meals.status = pending_confirm`，`recognize_log` 存 `{ thought, items, refs, model, stagesMs }`；发 `done`。
   - 所有模型都失败：`status = failed`，`fail_reason` 为 `UNAVAILABLE`；全站上限为 `BUDGET`；发 `done`。

7. `bus.ts`：识别在后台跑，页面断开不影响。

```ts
// mealId → 已发事件 + 订阅者；识别结束 60 秒后清理
export function startRecognition(mealId: number, run: (emit: (e: RecognizeEvent) => void) => Promise<void>): void;
// 先把已发事件按顺序补发，再接收新事件；识别已结束且已清理时返回 null
export function subscribe(mealId: number, onEvent: (e: RecognizeEvent) => void): (() => void) | null;
```

   单进程内存实现即可（健康小助手只跑一个进程）。

**接口**
- `POST /api/meals/recognize`：表单字段 `photos`（0–3 个文件）、`text`、`date`、`mealType`、`mealId`（重试时）、`model`（可选）。校验失败照旧返回 400 JSON；通过后建草稿、`startRecognition`，响应 `text/event-stream`，用 `subscribe` 把事件写成 `event: <type>\ndata: <json>\n\n`，收到 `done` 后关闭。客户端断开只取消订阅，不影响识别。
- `GET /api/meals/[id]/events`：同样的事件流，用于刷新页面后接着看；识别已结束时从 `recognize_log` 拼出 `items`、`matches`、`done` 三个事件发完即关。只能看自己的餐食。
- `GET /api/meals/[id]`（已有就扩展）：返回 `status`、`recognize_log`、照片列表。
- 第 2、3 张照片存 `more_photos`；照片读取接口支持读到这些路径（仍只能读自己的）。
- 确认接口 `app/api/meals/schema.ts`：`source` 加 `food`，增加可选 `foodId`（≤40）、`basis`、`gramsBasis`（≤64）；`confirmMeal` 写入新列。「我的菜品」自动沉淀规则不变。

**测试**（假网关）：
- `split.ts`：标记完整在一块里；标记拆成 `<<<JS` + `ON>>>`；没有标记直接 `{"items"`；标记后面没有内容。
- `fixPer100`：越界截断；三者和 >100 按比例缩；`model` 来源热量不符时按宏量重算；`food` 来源热量不动。
- `composePer100`：番茄 140 g + 鸡蛋 70 g + 花生油 10 g 用库里真实值算，结果与手算一致（保留 1 位小数）。
- `applyChoices`：候选外的 foodId 退回 model；compose 部分 part 无效时只用有效的；全部无效退回 model。
- 接口：事件顺序 `stage look start → thought… → items → stage look done → stage match start → matches → stage match done → stage calc start → items → stage calc done → done`；第 1 轮非法 JSON 时走修 JSON 并成功；清单为空时重试成功；第 2 轮报错时最终 `items` 等于第 1 轮的；所有模型都失败时 `done failed UNAVAILABLE`；请求中途断开后草稿仍变为 `pending_confirm`；用户 A 订阅不到用户 B 的事件流。

## [x] 任务 5（HA）：记一餐识别界面

**入口与照片**（`app/meal/MealClient.tsx` 及拆出的组件）
- 拍照 / 从相册选，最多 3 张，缩略图横排可删除；电脑上支持拖拽和多选。
- 提交按钮下方一行小号灰字「模型 · {显示名}」，点开模型选择面板（见任务 7 的 `ModelPicker`），用途：有照片为 `vision`，纯文字为 `text`。

**识别视图**（新建 `app/meal/RecognizeView.tsx`，按设计文档 6 节「记一餐」）
- 点提交后立即切到识别视图，同时用 `fetch` 读 `POST /api/meals/recognize` 的事件流（不用 `EventSource`，因为要发表单）；刷新页面或从记录进入识别中的草稿时，用 `GET /api/meals/[id]/events` 接着看。
- 照片缩略图：识别中有一道从上往下的浅色扫光（CSS 动画，`prefers-reduced-motion` 时关闭）。
- 阶段进度：三行「看图」「查食物库」「算营养」，状态为等待（灰点）、进行中（转圈）、完成（打勾 + 用时，如「2.4 秒」）。「看图」下方逐字显示观察文字（灰色正文字号，末尾闪烁光标，看图完成后光标消失）；「查食物库」下方列出匹配到的条目（每条一行小字）。
- 食物卡片：收到 `items` 时逐个出现（每张间隔 80 毫秒淡入上移）；第二次收到 `items` 时原位更新，数字有变化的闪一下底色。卡片内容：
  - 名称 + 来源小标签（`basisLabel`，浅灰底小字）；
  - 克数步进（−/+ 每次 10 克，长按连续；可直接输入，沿用第二轮修复第 8 条的输入方式）；
  - 份量快捷选项（`portions`，最多 4 个胶囊按钮，点了直接把克数设为该值，当前克数等于某个选项时该选项高亮）；
  - 热量（大号数字）；
  - 点卡片展开：三大营养素、配料（`ingredients`；选的是中式菜品库条目时显示该条 `recipe.ingredients`）、估算依据（`gramsBasis`）；
  - 右上角删除。
- 卡片列表末尾「添加食物」，打开任务 6 的添加面板。
- 底部固定栏：合计热量（数字从旧值滚动到新值，300 毫秒）和「保存」；`done` 之前「保存」不可点。
- 手机：单列，阶段进度在上；全部完成后阶段进度折叠成一行「识别完成 · 用时 6.2 秒」，点击展开。电脑（≥ 1024）：左栏照片 + 阶段进度，右栏卡片和底部栏；768–1023 单列加宽。
- `done failed`：阶段进度停在当前步，卡片区只显示三个按钮「重试」「从食物库添加」「手动填写」，不显示错误码和解释文字。重试时带 `mealId`。
- 样式沿用 `app/ios.css` 的变量和组件，不新造一套颜色。

**测试**：组件里的纯逻辑（克数步进边界、份量选项高亮判断、合计计算用 `sumTotals`）写单元测试；界面在 5 个宽度下逐一检查。

## [x] 任务 6（HA）：从食物库添加

新建 `app/meal/AddFoodSheet.tsx`（底部面板，电脑上为居中弹窗），三个页签：
- **食物库**：搜索框（输入停 300 毫秒后查 `/api/foods/search`），结果每行：显示名、来源小字、每 100 克热量；点一条进入克数设置：克数输入 + 份量快捷选项（`mergePortions` 的结果，前端可调一个返回份量的接口，或检索接口直接带回合并后的 `portions`）+ 实时热量，「加入」后作为 `source: "food"`、`basis: "food"`、`foodId` 加入清单；
- **我的菜品**：沿用现有我的菜品选择；
- **手动填写**：沿用现有手动填写（名称、克数、热量必填，三大营养素可空）。

搜索无结果时只显示「没有找到」。名称超过 32 字时截到 32 字。

记一餐首页的「我的菜品」入口旁边加「食物库」入口，直接打开这个面板（不拍照不调 AI）。

## [x] 任务 7（HA）：模型选择与问答一定出结果

**模型选择** 新建 `app/components/ModelPicker.tsx`（放到现有公共组件目录，以实际目录为准）：
- 接口 `GET /api/ai/models?purpose=vision|text`：需要登录，转调 `aiModels`。
- 显示：一行小号灰字「模型 · {显示名}」，可点击；点开底部面板，列出模型显示名（默认的后面小字「默认」），单选，选中即关闭。
- 存储：`localStorage` 键 `health.model.vision`、`health.model.text`；读取时如果不在当前列表里，当作没选（用默认）。列表为空时这一行不显示。
- 记一餐和问答发请求时带上选中的模型（没选不带）。

**问答** `lib/server/ask/run.ts`、`app/ask/AskClient.tsx`：
- 请求体加可选 `model`，透传给 `aiChatStream`。
- 工具执行出错：不抛出，把 `{ "error": "暂时查不到" }` 作为工具结果交给模型。
- 系统提示词加一句：查不到用户数据时，按一般情况给出建议，并说明是一般性建议。
- 流式中途出错：
  - 还没输出任何文字：用 `aiModels("text")` 里下一个模型重做这一轮；
  - 已输出部分文字：发 `reset` 事件，前端清掉当前这条回答已显示的文字，然后用下一个模型重做整轮回答；
  - 最多换 2 次；都失败才发 `error`，前端在这条回答下显示「没有答完」和「重试」按钮（重试 = 用同一个问题再问一次，不新建会话）。
- 前端处理 `reset` 事件。

**测试**：工具出错时回答照常完成；第一次流中途断开时收到 `reset` 且最终回答完整；两次都失败时收到 `error`；模型参数透传。

## [x] 任务 8（HA）：数据来源页

「我的」页加一项「数据来源」，进入 `/me/sources`：按 `foodlib/README.md`「来源与授权」表列出各来源的中文名称、发布机构、版本和授权声明（日本那条要原样包含「日本食品標準成分表（八訂）増補2023年から引用」；新马那条写明论文出处和 CC BY 4.0；中式菜品库写明「菜谱来自开源项目 HowToCook，营养按原料数据计算」）。纯静态页面，样式用现有列表样式。

## [x] 任务 9（TB + HA）：本机联调

**假模型服务** `TB/dev/fake-llm.mjs`：
- 流式请求且消息里有「你是营养师」：按 200 毫秒一块吐出「看到一碗白米饭和一盘番茄炒蛋，碗口约 11 厘米，米饭大约八分满。」，然后 `\n<<<JSON>>>\n` 和第 1 轮 JSON（米饭 `food`；番茄炒蛋 `dish`，配料番茄、鸡蛋、花生油）。为了测拆分，把标记拆在两块里发。
- 非流式且消息里有「请为每种食物选定数据来源」：返回第 2 轮选择 JSON（这个判断放在「你是营养师」之前），米饭选 `cn_fct6:012401x`，番茄炒蛋 `compose`（番茄 `cn_fct6:043119`、鸡蛋 `cn_fct6:111101x`、花生油 `cn_fct6:192007`）。
- 非流式且消息里有「你是营养师」（修 JSON 重试会走到这里）：沿用原有的清单 JSON。
- 新增环境变量开关 `FAKE_FAIL=round1_bad_json|round2_error|stream_cut`，用于手工验证各兜底分支：`round1_bad_json` 让第 1 轮流式输出的 JSON 少一个右括号；`round2_error` 让第 2 轮返回 500；`stream_cut` 让问答流式输出两块后直接断开（只在第一次请求时断，之后正常）。
- 原有分支保持不变。

**百宝箱后台**（用 new-api 计划任务 7 建的本机测试管理员自己操作；操作前记下原值）：`vision` 配两个模型（假服务里模型名随意，例如 `fake-vision-a` 默认、`fake-vision-b`），`text` 配一个。

**联调检查**（每项写清怎么看的、结果如何）：
1. `pnpm migrate` + `pnpm foodlib:import` 后 `SELECT COUNT(*) FROM foods` = 24745，其中 `source = 'cn_dish'` 346 条。
2. 拍两张照片提交：观察文字逐字出现；两张卡片先后出现；第 2 轮后番茄炒蛋标签变为「按配料计算」、米饭为「中国食物成分表」（假服务第 2 轮另加一个分支：清单里有「宫保鸡丁」时选 `cn_dish:宫保鸡丁`，标签为「中式菜谱计算」，用 `FAKE_DISH=kungpao` 切换第 1 轮清单来验证）；合计热量变化；保存后今日页数字正确。
3. 提交后立即刷新页面：回到该草稿能接着看到结果。
4. `FAKE_FAIL=round1_bad_json`：仍然出结果。`round2_error`：出结果、标签为「估算」。停掉假服务：显示三个按钮，没有错误码。
5. 模型选择：记一餐和问答各切换一次，百宝箱账本里模型名对应。
6. 用户超过个人额度（把测试账号额度设成 1）：识别和问答照常，后台该用户当日用量标红。
7. 问答 `FAKE_FAIL=stream_cut`：先出现半截，随后被清掉并出现完整回答。
8. 「从食物库添加」：搜「椰浆饭」「粥」「Kung pao」都有结果，加入后克数和热量正确。
9. 5 个宽度下检查记一餐、识别视图、添加面板、模型选择面板、数据来源页。

联调结束：假服务停掉，测试用的路由和额度改动自己恢复成原值，并在汇报里列出恢复了哪些。

## 全部完成后的自我复核（必须做）

1. 对照本计划逐个任务、逐条要求核对代码，列出每条对应的文件和行号；没做到的补上。
2. 对照健康小助手设计文档 4.1–4.6、5.6、6、8、9 节和百宝箱设计文档 3.1、3.3 节，逐条确认实现一致；不一致的以本计划为准，在汇报里逐条列出。
3. 全局搜索 `assertQuota`、`USER_QUOTA_EXCEEDED`、`upsertRoute`、`resolveRoute(`，确认没有遗漏的旧调用。
4. 新写的界面文案逐句检查：有没有预告流程、解释后果的说明小字，有没有 emoji、「小米」「米家」「截图」。
5. 两个项目跑 `pnpm test`、`pnpm typecheck`、`pnpm build`，全部通过。
6. 联调检查 9 项全部重新跑一遍（不是只跑改过的）。
7. 复核中发现的问题先修，再汇报。

## 汇报

每个任务：改了哪些文件、新增了哪些测试、怎么复核的、结果；偏离计划的地方和原因；需要我做什么。最后给出两个项目 `pnpm test`、`pnpm typecheck`、`pnpm build` 的结果。

## 下一轮（真实模型联调，本轮不做）

服务器部署 new-api、配好真实渠道后：
- 用 10 张以上真实餐食照片（家常菜、外卖、食堂、新马小吃、西餐各几张）对比识别结果与实际称重，记录食物名称对不对、克数误差、最终热量误差，按结果调提示词。
- 比较 `qwen3.7-plus` 和 `qwen3.8-omni-flash` 的准确率、耗时、费用，决定默认模型。
- 联网查询：配好 `search` 路由后，用连锁店饮品、品牌零食各试几次。
- 翻译脚本：用文字模型把日本、美国、英国、澳大利亚条目的名称批量译成中文写回 `foods.jsonl` 的 `nameZh`（每批 80 条，预计费用 1–2 元），重新导入。
