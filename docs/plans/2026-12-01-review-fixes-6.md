# 第六轮核查修复清单

> 日期：2026-12-01。来源：复核第五轮修复（`2026-12-01-review-fixes-5.md` 第 1–3 条）。复核方式：
> - 读第 1 条改动的代码和新增测试；
> - 自己跑 TB、HA 的 `pnpm test`、`pnpm typecheck`、`pnpm build`；
> - 用真实库数据查 35 个常用词的前 3 条（默认模式和 `ingredient` 模式）；
> - 查开发库的供应商、会话、路由、用户 18 的导入记录，查临时目录。
>
> 涉及项目：
> - TB：`/Users/zhangming/Documents/workspace/personal/toolbox`
> - HA：`/Users/zhangming/Documents/workspace/personal/health-assistant`
>
> 下文的相对路径都以所在项目为根，HA 的文件写成 `HA/…`。

## 上一轮复核结论

- **第五轮第 1–3 条全部落实**：
  - `rank.ts` 拆主名和中括号别名，`search.ts` 的 `ingredient` 选项、`pipeline.ts` 传参都和清单一致；
  - 清单要求的 15 个词，`ingredient` 模式前 3 条都对，菜名类关键词默认模式没有变差。
- **测试结果**（我自己跑的）：TB 95、HA 157 个测试通过，两个项目类型检查、构建都通过。
- **开发库**：
  - 供应商 1 的 Base URL 已恢复为 `https://example.invalid/v1`；
  - 路由 5 条；
  - `sessions` 里已没有登录桥会话；
  - 用户 18 的睡眠、运动导入记录都在。
- **清单列出的临时文件都已删除**。

## 执行规则

- 按编号顺序修。每条改完：能写自动化测试的先写测试（先失败后通过），然后跑所在项目的 `pnpm test`、`pnpm typecheck`。
- 每完成一条，把本文件对应条目标题前的 `[ ]` 改为 `[x]`。
- 修复方式与本清单一致。本轮不停下来问：确有更好的做法，仍按清单做，把建议写进汇报；无法照做时，选最接近清单的做法继续，在汇报里写明原因。
- 临时脚本、Cookie 只放在系统临时目录下自己新建的一个目录里，用完整个目录删掉；任何密码都不写进文件。
- 禁止执行 git add、git commit、git push 及其他写入 Git 历史的操作。
- 不新增、不升级依赖。不把任何真实 Key、令牌、密码写进代码、测试、文档或聊天。

---

## 一、重要问题（P1）

### [x] 1. 还有一批常用配料查不到原料条目——实测

**现象**：清单要求的 15 个词修好了。我又抽查了 20 个常用配料，下面这些在 `searchFoods(q, { ingredient: true, limit: 3 })` 里没有对应的原料条目：

| 关键词 | 实际前 3 条 | 应该命中的条目 |
|---|---|---|
| 青椒 | （空） | `cn_fct6:043123` |
| 生姜 | （空） | `cn_fct6:047301` |
| 鸡肉 | 鸡肉松、火鸡肉、高汤块(鸡肉) | `cn_fct6:091101x` |
| 大米 | 淀粉（大米） | `cn_fct6:012001x` |
| 排骨 | 排骨酱、酱排骨、高汤块(排骨) | `cn_fct6:081131` |
| 虾 | 虾虎、虾酱、虾皮 | `cn_fct6:122106` |
| 白糖 | （砂糖類） 車糖 上白糖 | `jp_mext:03003` |
| 鸡胸肉 | 牛前胸肉、鸡胸脯肉、鸡胸骨汤 | `cn_fct6:091112` 应排第一 |
| 五花肉 | 牛五花肉火锅片、猪肉（奶面）［硬五花］… | `cn_fct6:081107` 应排第一 |

**原因**：
- 青椒：全文检索前 50 条全是「青椒肉丝」这类成品菜，`ingredient` 模式在 SQL 取完 50 条之后才过滤 dish，过滤完就空了。
- 其余几个词：库里原料的名字和日常叫法不一样（「姜［黄姜］」「稻米」「猪小排」「对虾」「白砂糖」），靠名字排序解决不了。
- `HA/foodlib/ingredient_map.json` 已经有一份整理好的对照表，共 226 条规则，内容是「原料叫法 → 食物库条目」，例如：
  - 「青椒、尖椒、青辣椒」→ `cn_fct6:043123`
  - 「老姜、生姜、姜片」→ `cn_fct6:047301`
  - 「白砂糖、白糖」→ `jp_mext:03003`

  中式菜品库那 346 道菜就是按它算出来的，但识别流程没有用它。

**修复**：
1. `HA/lib/server/foods/search.ts`：`ingredient: true` 时，在 SQL 的 WHERE 里加 `kind <> 'dish'`（全文和单字 LIKE 两条 SQL 都加），让取出的 50 条已经是原料。JS 里现有的 dish 过滤可以保留。
2. 新建 `HA/lib/server/foods/ingredient-map.ts`，导出 `mapIngredient(name: string): string | null`。
   - 读取 `HA/foodlib/ingredient_map.json` 的 `items`，用 `import` 读 JSON，`tsconfig` 已开 `resolveJsonModule`。
   - 匹配规则和 `HA/foodlib/dishes.py` 的 `lookup` 一致：名字（忽略大小写）包含某条规则的任一关键词就算命中，多条命中时取命中关键词最长的那条。注意不是 JSON 里「说明」写的第一条为准，以 `lookup` 的代码为准。
   - `food` 是 `zero` 或 `water`，或者规则带 `factor`，都返回 `null`。
3. `HA/lib/server/foods/search.ts` 新增 `getFoodsByIds(ids: string[]): Promise<FoodHit[]>`。
   - 字段和 `searchFoods` 返回的一样，按传入顺序返回；
   - 抽出现有组装 `FoodHit` 的代码复用，不要写两份。
4. `HA/lib/server/recognize/pipeline.ts` 查配料时：
   - 先用 `mapIngredient(g.name)` 找对照条目；
   - 有就用 `getFoodsByIds` 取出，放在候选最前面，再接上中文名和英文名的检索结果；
   - 去重后取前 3。
   - 查食物本身不变。

**测试**：
- `HA/tests/foods.test.ts`：
  - `mapIngredient` 纯函数：
    - 青椒 → `cn_fct6:043123`；
    - 生姜、姜丝 → `cn_fct6:047301`；
    - 鸡胸肉 → `cn_fct6:091112`（不能命中「鸡」或「鸡肉」那条，验证最长关键词优先）；
    - 盐 → `null`；
    - 清水 → `null`；
    - 水淀粉 → `null`（带 `factor`）；
    - 不存在的食物xyz → `null`。
  - 真实数据：`ingredient_map.json` 里所有不是 `zero`/`water` 的 `food` id 在 `foods` 表里都存在。缺的列出来，在汇报里写明。
  - 真实数据：`searchFoods("青椒", { ingredient: true, limit: 3 })` 不为空，并且都不是 dish。
- `HA/tests/recognize.test.ts`：配料「青椒」「生姜」的配料候选第一条分别是 `cn_fct6:043123`、`cn_fct6:047301`。用现有的识别流程测试方式，改第 1 轮假返回里的配料即可。
- 第五轮新增的用例和其他现有用例保持通过。

**复核**：
- 在汇报里给出下面这些词的配料候选前 3 条（按识别流程的取法：对照条目在前，再接检索结果）：

  > 青椒、生姜、鸡肉、鸡胸肉、大米、排骨、五花肉、虾、鱼、白糖、牛奶、土豆、西红柿、猪肉、牛肉、鸡蛋、大白菜、花生油、豆腐、葱

- 写一个只在临时目录里运行的小脚本，或一个跑完删除的临时测试，来输出这张表，不留在项目里。

---

## 二、一般问题（P2）

### [x] 2. 临时目录还有上一轮留下的明文测试密码——实测

**现象**：第五轮清单只列了我当时找到的文件，`/tmp` 里还有第四轮修复时留下的：
- `/tmp/rv4_pass.txt`（明文测试密码）
- `/tmp/rv4_register.json`
- `/tmp/rv4_fake_llm.log`
- `/tmp/rv4_recog_headers.txt`
- `/tmp/rv4_recog_sse.txt`
- `/tmp/ha-headers.txt`
- `/tmp/parse-ha-wav.test.ts`

**修复**：
- 删除这 7 个文件，只删这些。不要打开或输出它们的内容。
- `/tmp/rv5-run/` 里是正在运行的 dev server 日志，不含敏感信息，本轮不动。

---

## 全部完成后的自我复核

1. TB、HA 各跑 `pnpm test`、`pnpm typecheck`、`pnpm build`，全部通过。
2. 第 1 条的配料候选表贴进汇报；`ingredient_map.json` 里缺失的 id，没有就写「无」。
3. 第 2 条列出的 7 个文件都已不存在。
4. 本轮如果启动过 4010 假服务，确认已停；供应商 1 的 Base URL 仍是 `https://example.invalid/v1`。
