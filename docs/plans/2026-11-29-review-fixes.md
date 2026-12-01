# 三期完成后的核查修复清单

> 日期：2026-11-29　来源：对百宝箱、健康小助手、知命接入的逐文件代码审查 + 本机浏览器实测（用本地假模型跑通了全部 AI 链路）
> 涉及项目：`/Users/zhangming/Documents/workspace/personal/toolbox`（下文简称 TB）、`/Users/zhangming/Documents/workspace/personal/health-assistant`（简称 HA）、`/Users/zhangming/Documents/workspace/personal/fate-ai`（简称 FA）
> 标注：「实测」= 已在浏览器或接口上复现；「代码」= 读代码确认、未单独复现。

## 执行规则

- 按编号顺序修。每条改完：能写自动化测试的先写测试（先失败后通过），然后跑所在项目的 `pnpm test`、`pnpm typecheck`。
- 涉及界面的条目，改完在 375、768、1440 三个宽度下核对，并与 `toolbox/prototype/v2/` 对照（原型只读，原型本身的错误以本清单为准）。
- 每完成一条，把本文件对应条目标题前的 `[ ]` 改为 `[x]`。
- 修复方式必须与本清单一致；确有更好的做法或无法照做时，先停下来问，不要自行改方案。

---

## 一、严重问题（P0）

### [x] 1. 长期登录的 Cookie 永远不会续期（TB、HA、FA）——实测

- 现象：登录满 90 天后一定被登出，期间每天使用也没用。实测：把会话 `last_renewed_at` 改为 2 天前，先打开页面再调 `/api/auth/touch`，响应**没有** `Set-Cookie`；只有不经过页面、直接调 touch 才会下发。
- 根因：页面服务端渲染时 `getPageUser()` → `verifySession()` 已经把数据库里的会话续期了；随后 `SessionKeeper` 调 touch，`verifySession` 发现「1 天内已续过」，返回 `renewed: false`，touch 就不下发 Cookie。健康小助手和知命也会通过内部校验接口续期数据库，但它们根本不调 touch。
- 改法：
  1. TB `app/api/auth/touch/route.ts`：只要会话有效，**每次**都按数据库当前的 `expiresAt` 重新下发 Cookie（不再看 `renewed`）。
  2. HA `components/Shell.tsx`：挂载时调用一次 `fetch("/api/auth/touch", { method: "POST" })`（用以 `/api/` 开头的绝对路径，`fetch` 不会加 basePath，请求会到百宝箱）；返回 401 时跳 `/login?redirect=<当前路径>`。
  3. FA：在页面入口（`components/useReport.ts` 的 `initializeBrowserSession` 或根布局的客户端组件）同样调用一次 touch。
- 测试：TB 新增接口测试——会话 `last_renewed_at` 设为 2 天前 → 先调 `verifySession(token)`（模拟页面渲染）→ 再调 touch，断言响应带 `Set-Cookie`，且 `Max-Age` 约等于 7776000。

### [x] 2. 从首页 / 周报 / 体检报告带问题进入问答页时，AI 回答被拼进用户气泡——实测

- 现象：已有历史会话时，访问 `/health/ask?q=...`：页面只剩一个红色用户气泡，内容是「问题 + AI 回答」连在一起，AI 卡片消失。百宝箱首页提问框、首页常问问题、周报「问问这份周报」、体检「问问这份报告」都走这条路径。
- 根因：HA `app/ask/AskClient.tsx` 挂载时 `loadSessions()` 和 `ask(initialQ, true)` 并发执行。`loadSessions` 返回较晚，用 `setCurrent` / `setMessages` 覆盖了正在流式输出的消息列表；之后的 `delta` 事件用 `patchLast` 打到了用户消息上。
- 改法：
  1. 有 `initialQ` 时，挂载流程改为串行：先只拉会话列表（不设置 `current` / `messages`），再 `ask(initialQ, true)`；没有 `initialQ` 时保持原逻辑。
  2. 提问开始后用 `history.replaceState` 去掉地址里的 `?q=`，避免刷新时重复提问。
  3. 流式事件不再 patch「最后一条」，而是 patch 本次提问创建的那条 AI 消息（记下它在数组中的下标或临时 id）。
- 验收：已有会话时，分别从百宝箱首页提问框、周报「问问这份周报」、体检「问问这份报告」进入，回答都在 AI 卡片里，会话列表正确。

### [x] 3. 问答「依据」链接多了一层 `/health`——实测

- 现象：依据链接是 `/health/health/data#sleep`，点进去 404。
- 根因：HA `lib/server/ask/tools.ts` 里 `ref.href` 写成 `/health/data#...`，前端用 `next/link` 渲染时又自动加了 basePath。
- 改法：`tools.ts` 里所有 `href` 去掉 `/health` 前缀（如 `/data#sleep`、`/me`、`/food`、`/checkup`）；`AskClient` 渲染历史消息时，对已存库的旧数据做兼容：`href.replace(/^\/health(?=\/)/, "")`。
- 测试：更新 `tests/ask.test.ts` 中对 ref 的断言。

### [x] 4. 今日页提问框跳到 404、右上角头像跳到百宝箱——实测

- 位置：HA `app/TodayClient.tsx` 第 90 行 `location.href = "/ask?q=..."` 跳到百宝箱的 `/ask`（404）；第 94 行 `<a href="/me">` 跳到百宝箱个人中心，而设计要求进入健康小助手的「我的」。
- 改法：提问用 `router.push(\`/ask?q=${encodeURIComponent(q)}\`)`，头像改为 `<Link href="/me">`。改完全局搜索 HA 里 `location.href =` 与 `<a ... href="/`，确认除「回到百宝箱」外没有遗漏 basePath 的跳转。

### [x] 5. 同一餐次记两次，今日页只显示第一条——实测

- 现象：午餐记了两条（番茄炒蛋米饭、苹果），饮食标题显示「2 餐 · 468 千卡」，列表只显示第一条，第二条看不到也删不掉。
- 根因：HA `app/TodayClient.tsx` 第 151 行 `t.meals.find((x) => x.mealType === k)` 只取第一条。
- 改法：每个餐次汇总该餐次的全部记录：行内热量为合计、食物名为全部记录的食物，时间取最早一条；展开后按记录分组列出，每条记录各有「删除这条记录」。
- 「饮食」标题的「N 餐」改为按有记录的餐次计数，与列表一致。

### [x] 6. 记一餐识别后改餐次或日期，保存时仍按识别时的值——实测

- 现象：午餐识别完，切到「晚餐」再保存，结果记成了午餐。
- 根因：HA `app/api/meals/[id]/confirm/route.ts` 只接收 `items`；`confirmMeal` 不更新 `date`、`meal_type`。
- 改法：confirm 请求体增加 `date`（YYYY-MM-DD）和 `mealType`，Zod 校验；`confirmMeal` 同时更新 `meals.date`、`meals.meal_type`；`MealClient.save()` 带上当前选择的值。
- 测试：`tests/meals.test.ts` 增加「识别后改餐次和日期，确认后以新值保存」。

### [x] 7. 安卓上导航栏、标签栏没有毛玻璃，滚动后文字叠在一起——实测

- 根因：源码 `ios.css` 同时写了 `backdrop-filter` 和 `-webkit-backdrop-filter`，但 Next 的 CSS 编译产物只剩 `-webkit-backdrop-filter`（实测下发的 CSS 文本如此）。安卓 Chrome 不支持带前缀的写法，所以毛玻璃失效；原型直接用浏览器打开是正常的。TB、HA 两个项目都有这个问题。
- 改法：为两个项目配置目标浏览器（例如在 `package.json` 增加 `"browserslist": ["chrome >= 100", "edge >= 100", "firefox >= 100", "safari >= 15", "ios_saf >= 15"]`），让编译产物同时保留两种写法。如果配置后仍被合并，换用其他方式保证产物里有不带前缀的 `backdrop-filter`，并在汇报里说明。
- 验收：`pnpm build` 后在 `.next` 产物的 CSS 里能搜到不带前缀的 `backdrop-filter:`；开发模式下用浏览器读取下发的 CSS，也能看到不带前缀的写法。

### [x] 8. 「记录」面板里的快捷项在当前页无效，「我的」页「目标期限」无效——实测

- 现象：在今日页点底部「记录 → 记体重」，地址变成 `/health?sheet=weight`，面板不弹；在数据页点「记录 → 血压血糖」同理；「我的」页「目标期限」跳 `/?sheet=goal`，今日页根本不处理 `goal`。
- 根因：HA `TodayClient`、`DataClient` 只在首次挂载时读 `sheet` 参数；`app/page.tsx` 只识别 `sheet=weight`。
- 改法：两个页面用 `useSearchParams()` 监听 `sheet`，变化时打开对应面板，打开后 `router.replace` 去掉参数；今日页支持 `sheet=weight` 和 `sheet=goal`。

### [x] 9. 修改目标面板保存后不关闭——实测

- 位置：HA `app/TodayClient.tsx` 第 234 行 `onSaved={() => router.refresh()}` 没有关闭面板。
- 改法：保存成功后关闭面板并刷新；保存前校验（开始日期合法、体重 25–300、计划天数 7–1000），失败显示「保存失败」。记体重面板同样补上失败提示。

### [x] 10. 家人共享两处问题——实测

- 10a 改不了可见范围：点「我分享给」里的家人没有任何反应。根因：HA `app/family/FamilyClient.tsx` 设置了 `editing`，但面板的 `open` 绑的是 `addOpen`。改法：编辑范围用独立的 `Sheet open={!!editing}`；打开「添加家人」时清空 `editing`。
- 10b 授权「血压血糖」后对方看不到：A 记了 150/95 并授权给 B，B 调 `/api/family/view/:ownerId` 的返回里没有 `manual`。根因：HA `lib/server/repo/shares.ts` 第 56–58 行查了数据但没写入 `out`。改法：返回 `manual: { bp, glucose, waist }`，分别为近 7 天最近一条（含 `measuredAt`），没有则为 null；`FamilyClient` 展示血压（已有）、血糖、腰围。
- 测试：`tests/family.test.ts` 增加「授权 manual 时返回最近一条血压 / 血糖 / 腰围；未授权时不返回」。

### [x] 11. 百宝箱首页问候语永远是「晚上好」——实测（北京时间 9 点显示「晚上好」）

- 根因：TB `app/page.tsx` 用 `zh-CN` 格式化小时，得到「9时」，`Number()` 后是 NaN，`greeting()` 的判断全部不成立。HA `app/api/recipes/route.ts` 里已经注释过这个坑。
- 改法：抽出 `lib/server/time.ts` 的 `beijingHour(now)`（`en-US` + `hourCycle: "h23"`），首页使用它。
- 测试：为 `beijingHour` 和问候语函数写单元测试（覆盖 0、9、12、15、20 点）。

### [x] 12. 后台保存用户设置，会把「跟随默认额度」固定成具体数值——实测

- 现象：打开普通用户的设置，不改任何东西直接保存，数据库 `daily_token_limit` 从 NULL 变成 100000，之后再改全局默认额度对该用户不生效。
- 根因：TB `listUsers()` 返回的 `limit` 是生效值，`UsersClient` 用它预填「每日上限」并原样提交。
- 改法：`listUsers()` 同时返回 `dailyTokenLimit`（单独设置的值，可空）和 `limit`（生效值）；编辑面板用 `dailyTokenLimit` 预填，空表示跟随默认；保存时只提交有变化的字段（这样管理员给自己改额度也不会触发 `CANNOT_CHANGE_SELF`）。列表里的进度条改用接口的 `limit`，去掉 `?? 100000` 的写死值。
- 测试：`tests/admin-api.test.ts` 增加「只改角色时不改动 daily_token_limit」。

---

## 二、重要问题（P1）

### [x] 13. 健康数据导入：长截图被压得太小——实测

- 现象：一张 1080×5400 的长截图上传后变成 480×2400，字号缩小一半以上；更长的截图压完基本无法识别。设计要求支持长截图。
- 根因：HA `app/import/ImportClient.tsx` 用 `compressImage(file, 2400, 0.85)` 按最长边压缩。
- 改法：
  1. 导入改为按宽度压缩：宽度不超过 1080，高度不限。
  2. 压缩后高度超过 2400 时，在前端纵向切成多段（每段不超过 2400 高，相邻两段重叠 80px），一次请求上传全部分段（表单字段 `image` 重复多次，最多 8 段）。
  3. `app/api/import/recognize/route.ts` 逐段保存，`recognizeHealthImage` 在同一条 vision 消息里按顺序附上全部分段；返回的 `imagePath` 用第一段。
  4. 每段仍受 3MB 上限约束，超出时降低质量重试一次。
- 测试：为切段函数写单元测试（尺寸、段数、重叠）；`tests/import.test.ts` 增加多段上传用例（假网关收到多张图）。

### [x] 14. 健康数据导入：额度用完或识别失败时不能手动填写——代码 + 实测

- 现象：额度用完时，接口返回了 `imagePath`，但前端丢弃了它，只显示「今日 AI 额度已用完」，没有任何出路；识别失败（502）时接口不返回 `imagePath`，前端只能重试。设计要求「保留图片，可重试或手动填写」。
- 改法：`recognize` 路由所有失败（422 / 429 / 502）都返回 `imagePath`；前端 `quota`、`failed` 两种状态保存 `imagePath`，并提供「手动填写」（`failed` 同时保留「重试」）。

### [x] 15. 额度用完时周报整页打不开、首页建议不说明原因——实测

- 周报：`/api/weekly` 在额度用完时返回 429，页面显示「周报暂时打不开」，连统计数字都看不到。改法：HA `app/api/weekly/route.ts` 对 429 与 502 一样处理——照常返回统计，`notes` 为 null，并返回 `notesError: "QUOTA" | "FAILED"`；前端分别显示「今日 AI 额度已用完」或「要点暂时生成不了」+「重试」。
- 首页「建议」、食谱推荐、问答：额度用完时统一显示「今日 AI 额度已用完」，其他失败显示原文案。
- 测试：`tests/weekly.test.ts` 增加额度用完的用例。

### [x] 16. 问答回答里的 Markdown 符号原样显示——实测

- 现象：回答中出现 `**近 7 天**` 这样的原文。
- 改法：HA `lib/server/ask/run.ts` 的系统提示词加一句「不使用 Markdown 符号」；前端渲染时去掉 `**`、`__`、行首的 `#` 和 `- ` 等标记，并保留换行（`white-space: pre-wrap`）。

### [x] 17. 我的菜品：不带照片保存会静默失败——实测

- 现象：新建菜品不选照片就点保存，接口返回 400，界面无任何变化（控制台报 Uncaught）。
- 改法：HA `app/food/FoodClient.tsx` 的 `DishSheet`：新建时没有照片、没有菜名或热量为 0，「保存」不可点；保存失败显示「保存失败」；「估算」允许只按菜名估算（接口已支持），不再要求先有照片。删除菜品的确认改用底部面板，不用浏览器原生 `confirm()`。

### [x] 18. 记一餐保存失败没有任何提示——代码

- 克数输入框可以输入小数，而接口要求整数，保存会 400 且无提示；名称被清空时同理。
- 改法：克数在 `patch` 时取整；保存前校验每项名称非空、克数 1–3000；接口报错时在清单底部显示「保存失败」，按钮恢复可点。

### [x] 19. 「我的」页热量预算与今日页会不一致——代码

- 根因：HA `app/me/MeClient.tsx` 用 `goal.planDays`（全周期）计算每周减重和预算，今日页用的是剩余天数，过了第一天两边就会不一致。
- 改法：`app/me/page.tsx` 调用 `loadToday()`，把服务端算好的 `budget` 传给 `MeClient`，不在前端重算；每周减重在引导页、目标面板、「我的」页统一保留两位小数。

### [x] 20. 首页「X 吃什么」会推荐已经记过的餐次——实测

- 现象：早上 9 点多，午餐已记两条，首页仍推荐「午餐吃什么」。
- 改法：HA `lib/server/recipes.ts` 的 `nextMealType` 改为：从当前时间之后的下一个餐次开始，跳过今天已经有记录的餐次；当天正餐都记完则推荐明天早餐（日期为明天）。
- 测试：`tests/recipes.test.ts` 增加用例。

### [x] 21. 百宝箱首页「今日摘要」写死只读健康小助手，没建档时是空卡——实测

- 现象：没有健康档案的用户，首页只剩一个「今日摘要 / 打开」标题，下面什么也没有。另外首页只渲染 `code === "health"` 的卡片，与「首页给各应用留口子」的要求不符。
- 改法：
  1. TB `app/page.tsx`：对所有启用且配置了 `widgetPath` 的应用各渲染一张卡片（`HealthWidget` 改为通用的 `AppWidget`，标题用接口返回的 `title`）。
  2. `items` 为空时，卡片内显示一行：左侧为应用返回的 `title`，右侧为「打开」。
  3. HA `app/api/widget/today/route.ts`：没有档案时 `link` 改为 `/health/onboarding`。

### [x] 22. 登录页「记住登录」勾选框没有任何作用——代码

- 会话固定 90 天，这个勾选框不影响任何行为。删除它（TB `app/login/LoginForm.tsx`）。

### [x] 23. 百宝箱管理后台的几处问题——实测

- 23a 开关样式坏：用户设置、供应商、应用面板里的「启用」开关被拉成整行宽，滑块停在左边。根因是 `ios.css` 第 108 行 `.field input { flex: 1 }` 的优先级高于第 115 行 `.switch { flex: none }`，开关被拉伸。改法：增加 `.field .switch { flex: none; width: 51px; }`（或同等写法），保证开关在 `.field` 内仍是 51×31 的标准尺寸，开启时滑块在右侧。
- 23b 电脑端左侧栏不高亮当前页：`app/admin/layout.tsx` 侧栏项没有 `on` 状态。改法：抽一个客户端组件按 `usePathname()` 高亮。
- 23c 「今日已花」为 0 时显示 `0.0000`：`yuan()` 对 0 显示 `0.00`，大于 0 且小于 0.01 时才显示 4 位小数。
- 23d 「重置凭证」没有确认：误点会让对应子应用立刻无法登录和调用 AI。改法：先弹确认面板，标题「重置 {应用名} 的凭证」，确认按钮为红字「重置」。
- 23e 应用编辑缺「描述」字段：首页卡片显示的描述在后台无法填写或修改。改法：编辑面板增加「描述」输入（最多 64 字），新建和编辑都提交。
- 23f 入口是外部网址（以 `http` 开头）的应用，首页卡片在新窗口打开（设计 3.4）。

### [x] 24. 百宝箱个人中心与原型不一致——实测

- 分组之间几乎没有间距。根因：TB `app/me/MeClient.tsx` 外层是 `<div className="wrap">`，缺少 `stack`。改为 `wrap stack`。
- 导航栏加「‹ 首页」返回（原型有）。
- 头像改为与健康小助手一致的浅红底、品牌红字（原型里的蓝色不对，以本条为准）。
- 补上原型里的「今日调用明细」分组：按应用 + 用途汇总当天的调用次数和 Token，每行如「看图识别 / 健康小助手 · 8 次」右侧「11,200 Token」，标题旁显示「共 N 次」，没有调用时显示「今天还没有调用」。数据由 `GET /api/me` 新增字段返回（从 `ai_calls` 按北京时间当天、当前用户汇总，应用名从 `apps` 表取）。先写接口测试再实现。

### [x] 25. 健康小助手的样式缺失与间距——实测

- 周报页「这周怎么样」出错时的文字贴着卡片边：根因是 `.state-box` 只定义在 meal / food / ask / checkup 各自的 css 里，`weekly.css` 没有。改法：把 `.state-box` 相关样式移到公共 `app/ios.css`，删除各页重复定义。
- 数据页手机宽度下，「健康周报 / 体检报告」入口卡片和下面「体重」标题之间没有间距，改为与其他分区一致。逐页检查「卡片 + 下一个分区标题」的间距。

### [x] 26. 建档引导页——实测

- 计算结果里基础代谢显示 1,587.5，带小数导致换行：BMR、TDEE、缺口一律取整显示。
- 身高、体重、目标体重的数字和单位离得太远，单位改为紧跟数字。
- 电脑端右侧「档案项目」标题旁的「点击任一项可跳转」是说明小字，删除（原型里有，以本条为准）。
- 新用户（还没有档案）时，导航栏返回是「我的」，点了又会被重定向回引导页。没有档案时返回改为「百宝箱」（跳 `/`）。

### [x] 27. 饮食页「更早的记录」——实测

- 完全没有记录时仍显示；往前加载返回空时按钮仍在，再点会重复请求同一区间。
- 改法：记录了「已加载到的最早日期」，每次往前加载 14 天；某次返回空时隐藏按钮；列表为空时不显示。

### [x] 28. 导入页「识别结果」旁的「数值可修改」——代码

- 说明小字，原型没有，删除。

### [x] 29. 今日页「建议」标题旁的「基于近 90 天的记录」——代码

- 与实际取数（体重近 30 天，其余近 7 天）不符，删除。

### [x] 30. 按住说话——代码

- 首次使用时会弹麦克风授权，用户在授权期间松手，录音开始后不会停止，按钮停在「松开结束」。改法：`getUserMedia` 返回前已松手的，拿到权限后立即停止并丢弃。
- 麦克风被拒绝、识别失败或额度用完时没有任何反馈。改法：按钮短暂显示「没听清」或「今日 AI 额度已用完」后恢复。

---

## 三、安全与健壮性（P2）

### [x] 31. 登录按 IP 锁定可以被伪造请求头绕过——代码

- 根因：TB `lib/server/auth/cookies.ts` 的 `clientIp()` 取 `X-Forwarded-For` 的第一个值；Nginx 的 `$proxy_add_x_forwarded_for` 是在客户端传来的值后面追加，第一个值由客户端控制。
- 改法：优先读 `X-Real-IP`（由 Nginx 设为 `$remote_addr`），没有时取 `X-Forwarded-For` 的最后一个值；`docs/DEPLOY.md` 与 `deploy/nginx.conf.example` 写明 `proxy_set_header X-Real-IP $remote_addr;`。
- 测试：`tests/auth-api.test.ts` 增加「伪造 X-Forwarded-For 第一个值不影响按 IP 计数」。

### [x] 32. 流式调用中途断开不记账——代码

- 根因：TB `lib/server/ai/upstream.ts` 的 `chatStream` 只在 `flush()` 里 resolve 用量；调用方中途取消或上游出错时 `flush` 不会执行，这次调用既不记账也不计入额度。
- 改法：用量 Promise 在流正常结束、被取消、出错三种情况下都要 resolve（取已解析到的用量）；后两种情况以 `status: "error"` 记账。
- 测试：`tests/upstream.test.ts` 用假上游模拟中途断开，断言仍有一条账本记录。

### [x] 33. 体检报告识别过程中服务重启，会永远停在「识别中」——代码

- 改法：HA 查询报告列表和详情时，把 `created_at` 超过 15 分钟仍为 `recognizing` 的报告改为 `failed`（可重试）。

### [x] 34. 并发注册同名用户返回 500——代码

- TB `app/api/auth/register/route.ts`：捕获唯一键冲突，返回 409 `USERNAME_TAKEN`。

---

## 四、本次核查已确认正常的部分（无需改动）

- 三个项目 `pnpm test`、`pnpm typecheck` 通过（TB 55、HA 82、FA 62 个测试）。
- 账号隔离：跨账号访问图片 404、路径穿越 404、查看未授权的家人数据 404；普通用户调后台接口 403；内部接口无凭证 401。
- 14 个页面在 375 / 768 / 1440 三个宽度下都没有横向滚动。
- 用假模型跑通：拍照识别、文字识别、健康数据导入、首页建议、食谱推荐、问答流式输出与工具调用、周报、体检报告识别、导出 Excel / CSV（CSV 带 BOM，xlsx 可打开）、额度用完时的 429。
- 记一餐、今日页、「我的」页的电脑端布局与原型一致。
