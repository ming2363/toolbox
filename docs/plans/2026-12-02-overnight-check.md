# 2026-12-02 无人值守巡检记录

> 项目：TB = `toolbox`（3000）、HA = `health-assistant`（3001）、假模型服务 4010。
> 页面统一从 `http://localhost:3000` 和 `http://localhost:3000/health/...` 进。
> 每个问题按「现象 / 复现步骤 / 证据 / 处理」记录。

## 准备

- 服务：TB `pnpm dev`（3000）、HA `pnpm dev`（3001）、TB `node dev/fake-llm.mjs`（4010）均已在后台启动。
- 已读：`dev/fake-llm.mjs`（`FAKE_FAIL=round1_bad_json|round2_error|stream_cut`、`FAKE_DISH=kungpao|search`、`/last`、`/log`）；`docs/plans/2026-11-29-food-recognition.md`（任务 4、7、9 的兜底要求）。
- 测试账号（密码随机生成，未落盘）：新建 `on12_adm`（id 16，已用 SQL 改为 admin）、`on12_usr`（id 17，普通用户）。未动其他管理员账号。
- 后台配置原值（测完全部恢复）：供应商 1 `测试供应商` openai `http://127.0.0.1:4010/v1`；路由 5 条：text/test-model、vision/test-vision、embedding/test-model、rerank/test-model、asr/test-model（均默认，sort 0）；`default_daily_tokens=100000`、`global_daily_cost_cap=20`；用户 16、17 的 `daily_token_limit` 为 NULL。

## 阶段 1：第四轮浏览器复核（`2026-12-01-review-fixes-4.md` 第四节第 2–7 条）

| 条目 | 方式 | 结果 |
|---|---|---|
| 2 测试 | TB/HA 各跑 `pnpm test`、`pnpm typecheck`、`pnpm build` | 全部通过（TB 95、HA 151 个测试） |
| 3 界面 | 记一餐识别视图（草稿 50）、问答页，375/768/1024/1280/1440 逐个宽度读 `scrollWidth/clientWidth` | 10 组全部相等，无横向滚动 |
| 4 行为·第 1 条 | 1440 和 375 各一遍：输入 200 → 热量实时 240 千卡、「小碗」取消高亮；失焦保持 200；草稿 200 点「+」得 210；原生鼠标按住「+」1.3 秒 220 → 330 | 4 点全部通过 |
| 4 行为·第 4 条 | `FAKE_FAIL=stream_cut`，新对话提问，每 700 毫秒抓一次 DOM | 第一次快照为半截「近 7 天你平均睡了 6 小时 40 分，」，之后回答完整；「查看了：近 7 天睡眠」全程保留；刷新后仍在，依据「近 7 天睡眠」在 |
| 5 文案 | `rg` 搜索 HA `app/`、`components/`：「小米」「米家」「截图」只出现在代码注释和发给模型的提示词里，界面没有；无 emoji；「后会/确认后/不影响」等说明小字 0 命中 | 通过 |
| 6 收尾 | 联调用路由的增删、假服务停止放在阶段 5 之后统一做 | 见文末 |

说明：
- 第 1 条的长按，Playwright 的 `locator.click({durationMs})` 只触发一次 `pointerdown` 就抬起，克数只加 10；改用原生鼠标坐标按住 1.3 秒后连续增加到 330，证明代码正确，前一种是模拟方式的问题。
- 第 2 条（search 路由）和第 4 条的 `round1_bad_json`/`round2_error` 实测放在阶段 2 一起做。

## 阶段 2：假服务场景回归

方式：接口脚本带会话 Cookie 读 `POST /api/meals/recognize` 的 SSE 事件流（文字、拍照各一次），问答读 `POST /api/ask/sessions/:id/messages`；每次切换模式都重启 4010 并带上对应环境变量。拍照用的是 `docs/samples/mi-fitness-sleep.jpg` 当占位图。

| 模式 | 记一餐（文字 / 拍照） | 问答 | 结论 |
|---|---|---|---|
| 正常 | 草稿 52 / 53：米饭「中国食物成分表」120 千卡，番茄炒蛋「按配料计算」94.6 千卡，配料含鸡蛋 | 25/26：`step → delta×3 → refs → done`，回答完整 | 通过 |
| `FAKE_DISH=kungpao` | 54 / 55：宫保鸡丁「中式菜谱计算」280 千卡 | 26：正常 | 通过 |
| `FAKE_DISH=search`（临时 search 路由 id 10） | 56 / 57：米饭 `basis=web`、标签「联网查询」、98/5.1/4.8/6.6；无多余 `kcal` 字段 | 27：正常 | 通过，路由已删 |
| `FAKE_FAIL=round1_bad_json` | 58 / 59：仍出结果；假服务 `/log` 多一次非流式请求（修 JSON） | 28：正常 | 通过 |
| `FAKE_FAIL=round2_error` | 60 / 61：第 2 轮 500 后跳过算营养，仍出结果，标签「估算」 | 29：正常 | 通过 |
| `FAKE_FAIL=stream_cut` | 62 / 63：识别不受影响 | 阶段 1 已实测：半截 → 清掉 → 完整，「查看了」保留 | 通过 |

附加两项：
- 识别中刷新（浏览器）：提交 450 毫秒后刷新，URL 保留 `?id=64`，结束后 2 张卡片、「食物清单」和观察文字各只出现 1 次，「保存」可点。通过。
- 换模型 / 重试后观察文字从头开始：浏览器实测需要临时改供应商指向坏端口触发换模型，改用单测验证——`tests/recognize.test.ts` 第 176 行（清单为空重试前有且只有一个 `reset`）和第 231 行（换到第 2 个模型前先发 `{text:"",reset:true}`）均通过。未做浏览器实测。

### 问题 1：「鸡蛋」检索排不进前 3，番茄炒蛋按配料计算时丢了鸡蛋
- 现象：正常模式下番茄炒蛋「按配料计算」只列出番茄、花生油，每 100 克 73.9 千卡、蛋白 0.8，明显偏低。
- 复现：文字「一碗米饭和一盘番茄炒蛋」识别，看最终 `items[1].ingredients`。
- 证据：`GET /api/foods/search?q=鸡蛋&limit=3` 返回 `鸡蛋饼`、`鸡蛋豆浆`、`鸡蛋（藏鸡蛋）`；MySQL 全文得分 `鸡蛋（藏鸡蛋）` 14.65、`鸡蛋（代表值）` 7.32；`rankFoods` 对「鸡蛋（藏鸡蛋）」和「鸡蛋（代表值）」都给 `startsWith` 40 分，代表值条目因全文得分低被挤出前 3，`applyChoices` 把 `cn_fct6:111101x` 当作不在候选里丢掉。
- 处理：已修。`lib/server/foods/rank.ts` 加 `isRepresentative`：名字去掉「（代表值）」后等于关键词的加 60 分。`tests/foods.test.ts` 新增用例「「鸡蛋」时「鸡蛋（代表值）」排在鸡蛋饼、鸡蛋豆浆前」和真实数据断言 `searchFoods("鸡蛋").slice(0,3)` 包含 `cn_fct6:111101x`（先失败 2 条，修后 11/11 通过）。修后番茄炒蛋 94.6 千卡、蛋白 4.7，配料含「鸡蛋（代表值）70」。

### 问题 2：「按配料计算」条目上多出 `kcal/protein/carb/fat` 字段
- 现象：`FAKE_DISH=search` 的最终 `items[1]` 上 `hasKcalField=true`，与 review-fixes-4 第 2 条「条目上不能再出现多余字段」不一致。
- 复现：任意识别，看 `items` 里 `basis=compose` 那项的键。
- 证据：`choose.ts` 第 42 行 `out({ ...fixed, kcalPer100g: fixed.kcal, … })`，`fixed` 展开后把 `kcal/protein/carb/fat` 也带上了。
- 处理：已修。去掉 `...fixed`，只写四个 `*Per100g`。`tests/recognize.test.ts` 第 101 行后补 `not.toHaveProperty("kcal")`/`("protein")` 断言（这条断言是在修完之后加的，没有留下先失败的记录）。22/22 通过。

## 阶段 3：健康小助手一期联调清单（`phase1-health.md` 第 4012 行第 1–8 项 + 第 3920 行 Step 4）

用户 17（`on12_usr`）用于本阶段；用户 16 作为「另一个账号」。

| 项 | 方式 | 证据 | 结果 |
|---|---|---|---|
| 1 未登录跳登录、登录后回到 onboarding | curl + 浏览器 | 未登录 `/health` → 307 `/login?redirect=%2Fhealth%2F`；用户 17 登录后 `/health` → 307 `/health/onboarding`，浏览器落在 `/health/onboarding`「1 / 7」 | 通过 |
| 2 建档 → 今日 → 记一餐四路径 → 数值变化 | 浏览器 + 接口 | 建档后「还可以吃 2,183 / 已吃 0」。文字：识别合计 388 → 保存后「已吃 388、还可以吃 1,795」。我的菜品：建「清炒时蔬」（id 17）后选中，标签「我的菜品」90 千卡 → 「已吃 478、1,705」。语音：接口 `/api/asr` 返回「一碗米饭和一份青菜」。拍照：浏览器扩展没有「允许访问文件网址」权限，选图失败；改用接口提交并确认（草稿 67 → 204）。 | 通过（拍照改用接口） |
| 3 导入两张样例图 → 数据页、今日页 | 接口 + 浏览器 | `/api/import/recognize` 两次都返回 `weight_report`（假服务固定返回，不区分图片），`confirm` 204；今日页体重 69.4、BMI 24.0；数据页有体重和身体成分；睡眠为空 | 通过 |
| 4 问答三个常问问题 + 会话列表 | 接口 + 浏览器 | 三问均 `step → delta×3 → refs → done`，会话 30/31/32 标题正确；刷新后列表保留 | 通过 |
| 5 导出 Excel、CSV | curl | xlsx 200（7,725 B，合法 Excel 2007+）；csv 200，带 BOM，表头中文，数据行正确；未登录 401 | 通过 |
| 6 首页今日摘要卡片 | 浏览器 | `/health/api/widget/today` 返回还可以吃 1,697 / 体重 69.4 / 喝水 0；首页渲染「今日健康」卡，三项齐全（无睡眠数据所以没有睡眠项） | 通过 |
| 7 后台调用记录 | 接口 | `/api/admin/calls` 98 条：vision ok 16 / error 1、text ok 46 / error 23、embedding ok 8、asr ok 1、search ok 3；费用列为 0（测试供应商单价为 0）。error 来自 stream_cut 模式和切换假服务的间隙 | 通过 |
| 8 另一个账号隔离 | curl（用户 16 Cookie） | 用户 17 的餐食照片 → 404（本人 200）；`/api/meals/66` → 404；`/api/meals/66/events` → 404；用户 16 的会话列表只有自己的 25–29 | 通过 |
| 9 添加到主屏幕 | — | 需要 HTTPS 域名 | 跳过，计划里保持未勾 |
| Step 4 手动验收 | 浏览器 | 问「我最近睡得怎么样」：「查看了：近 7 天睡眠」、逐字回答；依据链接 `/health/data#sleep` 点击后落到睡眠分区；刷新后会话列表保留；三宽度在阶段 1 已覆盖 | 通过，已勾 |

阶段 3 小计：8 项通过，1 项按要求跳过；Step 4 通过并勾选。

## 阶段 4：全页面巡检

页面清单：TB `/`、`/me`、`/admin/ai`、`/admin/apps`、`/admin/users`、`/login`；HA `/health`、`/health/meal`、`/health/food`、`/health/ask`、`/health/data`、`/health/me`、`/health/me/sources`、`/health/onboarding`、`/health/import`、`/health/checkup`、`/health/family`、`/health/weekly`，共 18 个。

第一层（服务端 HTML，curl 带管理员 Cookie）：18 个页面全部 200（`/login` 已登录时 307 回首页，正常）；去掉 script/style 后的文本里「小米/米家/截图」、emoji、「后会/将会/确认后/不影响/将提示/会提示你/可以随时/之后会」均 0 命中。

第二层（浏览器，用户 16 登录态）：见下表。

| 页面 | 横向溢出（375/768/1024/1280/1440） | 控制台 error | 禁词 / emoji / 说明小字 |
|---|---|---|---|
| TB `/` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| TB `/me` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| TB `/admin/ai` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| TB `/admin/apps` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| TB `/admin/users` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/meal` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/food` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/ask` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/data` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/me` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/me/sources` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/onboarding` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/import` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/checkup` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/family` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |
| HA `/health/weekly` | 0/0/0/0/0 | 0 | 无 / 0 / 无 |

说明：
- 横向溢出读的是 `document.documentElement.scrollWidth - document.documentElement.clientWidth`，每个宽度各读一次。
- 控制台 error 用 `tab.dev.logs({levels:["error"]})` 按页面加载时间过滤。
- `/login` 已登录时服务端 307 回首页，浏览器层未单独巡检。
- 网络请求 4xx/5xx：浏览器 evaluate 沙箱里没有 `performance`，拿不到请求列表；改用接口层验证，阶段 3 已逐个请求各 API（识别、问答、导入、导出、今日卡片、调用记录、跨账号隔离），除有意验证的 401/404 外没有 4xx/5xx。

阶段 4 小计：17 个页面 × 5 宽度 = 85 项横向溢出检查全部为 0；控制台 error 0；禁词、emoji、说明小字 0 命中。通过 17/17。

## 阶段 5：修问题

### 问题 3：记一餐页识别中刷新，事件流请求被 abort 后抛未处理的拒绝
- 现象：记一餐识别进行中刷新页面，`MealClient` 重新拉事件流前会 `abort()` 上一条请求，`await fetch(...)` 在 try 外，浏览器控制台出现 `AbortError` 未处理拒绝。
- 复现：文字模式输入「一碗米饭和一盘番茄炒蛋」点「识别」，450 毫秒后刷新。
- 证据：`app/meal/MealClient.tsx` 第 102–111 行 `follow`：`aborter.current?.abort()` 后 `await fetch(...)` 没有 catch；只有读流 `readEvents` 包在 try 里。单测先失败：`AssertionError: promise rejected "AbortError: aborted" instead of resolving`。
- 处理：已修。`app/meal/recognize-logic.ts` 新增 `fetchFollow`（AbortError 时返回 null，其他错误照抛）；`MealClient.follow` 改用 `fetchFollow`，返回 null 直接 return。`tests/meal-ui.test.ts` 新增用例「事件流请求被新的请求 abort 时返回 null，不抛未处理的拒绝」（先失败，修后 7/7 通过）。浏览器复测：识别中刷新，URL 保留 `?id=68`，控制台 error 0，番茄炒蛋、米饭各出现 1 次，「保存」可点。

### 只记录不修的
- 无。拍照选图失败是浏览器扩展没有「允许访问文件网址」权限，假服务对两张样例图都返回体重报告，都属于测试环境限制，不是产品问题。

阶段 5 小计：修 1 个问题，新增 1 个测试。

## 收尾

- 后台路由：阶段 2 为测 `FAKE_DISH=search` 临时加的 search 路由（id 10）已删除；核对 `ai_routes` 现为 5 条（text/vision/embedding/rerank/asr，全部指向供应商 1、默认、sort 0），与开始前一致。供应商 1 `测试供应商`（openai，`http://127.0.0.1:4010/v1`）未改过。
- 用户额度：`default_daily_tokens`、`global_daily_cost_cap` 未改；用户 16、17 的 `daily_token_limit` 核对为 NULL。
- 账号：新建 `on12_adm`（id 16，SQL 改为 admin）、`on12_usr`（id 17，普通用户），密码随机生成、未落盘；原有管理员 1、12、15 未动。
- 假服务 4010 已停（pid 56243）；登录桥 4011 已停（pid 77678，是本次巡检临时写的签会话脚本，只允许用户 16/17）；`/tmp/tb-run/` 下的 4 个 Cookie 文件已删。3000、3001 保持运行（`/login` 200，`/health` 未登录 307，正常）。
- 全量验证：TB `pnpm test` 95/95、`pnpm typecheck` 通过、`pnpm build` 通过；HA `pnpm test` 153/153、`pnpm typecheck` 通过、`pnpm build` 通过。
- 未做浏览器实测的项：
  - 阶段 1 第 1 条的浏览器验收按用户要求跳过。
  - 阶段 2「换模型 / 重试后观察文字从头开始」改用单测 `tests/recognize.test.ts` 第 176、231 行验证。
  - 阶段 3 拍照路径选图：浏览器扩展没有「允许访问文件网址」权限，改用接口提交并确认。
  - 阶段 4 网络请求 4xx/5xx：浏览器 evaluate 沙箱没有 `performance`，改用接口层验证（阶段 3 已覆盖各 API）。
  - `/login` 页已登录时服务端 307 回首页，浏览器层未单独巡检。
- 需要用户决定、只记录未修的问题：无。
