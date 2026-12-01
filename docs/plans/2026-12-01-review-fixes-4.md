# 第四轮核查修复清单

> 日期：2026-12-01。来源：复核 `2026-11-30-review-fixes-3.md`（8 条）、`2026-11-29-newapi.md` 任务 7、`2026-11-29-food-recognition.md` 任务 1–9 的实现。复核方式：逐条对照计划读代码，自己跑三个项目的 `pnpm test`、`pnpm typecheck`、`pnpm build`，查本机开发库，并在浏览器里实测。
> 涉及项目：
> - TB：`/Users/zhangming/Documents/workspace/personal/toolbox`
> - HA：`/Users/zhangming/Documents/workspace/personal/health-assistant`
>
> 标注：「实测」表示已在浏览器或命令行复现；「代码」表示读代码确认，没有单独复现。

## 上一轮复核结论

- **第三轮 8 条全部落实**：
  - 豆包帧转字节、`binaryType`、`fail()` 清定时器、`engines` + `.npmrc` 都在；
  - 录音改读 `recording` ref；
  - 饮食页 `olderDate`；
  - 供应商改类型校验、路由表单按类型过滤；
  - 语音 OpenAI 分支按时长计费；
  - 百宝箱首页 375 宽度下主栏和右栏间距 20 像素，「0 Token」和「上限 100,000」分开（实测）。
- **拍照识别任务 1–9 的主体都做了**：
  - 多模型路由、指定模型、换模型重试、软额度；
  - 食物库检索、两轮识别、事件总线、刷新接着看；
  - 添加面板、模型选择、数据来源页。
- **测试结果**（我自己跑的）：TB 95、HA 143、FA 63 个测试通过（FA 另有 5 个跳过）；三个项目类型检查、构建都通过。
- **页面宽度**：记一餐（拍照、文字）、数据来源、饮食、问答、健康今日、百宝箱首页，共 7 个页面，在 375、768、1024、1280、1440 五个宽度下都没有横向滚动（实测）。
- **后台配置**：供应商 1 的 Base URL 是 `https://example.invalid/v1`，路由只剩 id 1–5，用户 12、14 的额度为 NULL，确实已恢复。

## 执行规则

- 按编号顺序修。每条改完：能写自动化测试的先写测试（先失败后通过），然后跑所在项目的 `pnpm test`、`pnpm typecheck`。
- 涉及界面的条目，改完在 375、768、1024、1280、1440 五个宽度下核对，不能有横向滚动。
- 每完成一条，把本文件对应条目标题前的 `[ ]` 改为 `[x]`。
- 修复方式与本清单一致。本轮不停下来问：确有更好的做法，仍按清单做，把建议写进汇报；无法照做时，选最接近清单的做法继续，在汇报里写明原因。
- 禁止执行 git add、git commit、git push 及其他写入 Git 历史的操作。
- 不新增、不升级依赖。不把任何真实 Key、令牌、密码写进代码、测试、文档或聊天。

---

## 一、重要问题（P1）

### [x] 1. 食物卡片克数：输入后失焦会丢掉新值，单项热量不随输入变化，长按只加一次——实测

> 2026-12-01 已完成：代码已改、单测通过；浏览器验收 4 点由复核方在 375、1024、1440 三个宽度下实测通过。结果：输入 200 时 232 千卡、「小碗」不高亮；失焦后保持 200；草稿 200 直接点「+」得 210；按住 1 秒到 300；无横向滚动。本条不用再做。

HA `app/meal/FoodCard.tsx`。这是新写的卡片组件，没沿用第三轮第 3 条在 `MealClient` 里的做法。

- **现象**（浏览器实测，米饭 100 克加入清单后）：
  - **新值被丢掉**：输入框改成 200，点页面空白处，克数回到 100。原因：`onBlur` 写的是 `onPatch(index, { gramDraft: undefined })`，直接丢掉草稿，没有落定；
  - **单项热量不变**：输入 200 时，合计跟着变了，卡片上的热量还是 116 千卡，「小碗」也还高亮。原因：第 17 行 `const grams = item.gramDraft != null ? item.grams : item.grams;` 两边一样，热量和份量高亮都用 `item.grams`；
  - **长按只加 10 克**：按住「+」1 秒，克数从 110 只变到 120。原因：`setInterval` 里的 `item.grams` 是按下那一刻的值，每次都设成同一个数；
  - **步进不看草稿**：输入框里有草稿时点「+」，是从旧克数加，草稿也没清掉。
- **改法**：
  - **新增纯函数**，放在 `app/meal/recognize-logic.ts`：
    - `commitDraft(item)`：返回 `{ grams: settleGrams(item), gramDraft: undefined }`；
    - `stepItem(item, delta)`：返回 `{ grams: stepGrams(effectiveGrams(item), delta), gramDraft: undefined }`。
  - **`MealClient` 新增 `step(idx, delta)`**：用函数式更新 `setItems((xs) => xs.map((x, i) => i === idx ? { ...x, ...stepItem(x, delta), edited: true } : x))`，每次都基于最新状态计算。
  - **`FoodCard` 改动**：
    - 加 `onStep` 属性；按下和长按的定时器都调 `onStep(index, ±10)`，不再自己算克数；
    - `onBlur` 改为 `onPatch(index, commitDraft(item))`；
    - 删掉第 17 行；
    - 热量和 `activePortion` 都用 `effectiveGrams(item)`。
- **测试**（`tests/meal-ui.test.ts`）：
  - `commitDraft`：草稿 `"200"` 得 200；`""` 和 `"abc"` 保留原值；`"0"` 得 1；`"5000"` 得 3000；
  - `stepItem`：草稿 `"200"` 时 +10 得 210，且草稿清空；没有草稿时 100 +10 得 110；2995 +10 得 3000；5 −10 得 1；
  - 连续调用 3 次 `stepItem`（每次传入上一次的结果）得 130。用这个说明长按基于最新值。
- **浏览器验收**（1440 和 375 各做一遍，加一条食物库米饭）：
  - 输入 200 后点空白处，克数保持 200；
  - 输入时卡片热量实时变成 232 千卡，「小碗」不再高亮；
  - 按住「+」约 1 秒，克数连续增加，不止 10 克；
  - 输入 200 后不失焦直接点「+」，结果是 210。

### [x] 2. 联网查询的结果没有写回，标签却变成「联网查询」——代码

- **现象**：
  - HA `lib/server/recognize/pipeline.ts` 第 167 行：`{ ...it, ...fixPer100(j, "web"), ... }`。
  - `j` 的字段是 `kcalPer100g`、`proteinPer100g`、`carbPer100g`、`fatPer100g`（`SEARCH_PROMPT` 规定的格式），`fixPer100` 读的是 `kcal`、`protein`、`carb`、`fat`，所以四项都按 0 处理。
  - 返回的 `{ kcal, protein, … }` 展开到条目上，也没有覆盖 `kcalPer100g` 等字段。
  - 结果：卡片标签显示「联网查询」，营养数值仍是第 1 轮的估算值。下一轮配上 `search` 路由后一定出错。本轮联调没有配 `search` 路由，所以没测出来。
- **改法**：
  - 先算 `const w = fixPer100({ kcal: j.kcalPer100g, protein: j.proteinPer100g, carb: j.carbPer100g, fat: j.fatPer100g }, "web")`；
  - 再写回 `kcalPer100g: w.kcal, proteinPer100g: w.protein, carbPer100g: w.carb, fatPer100g: w.fat`；
  - 条目上不能再出现多余的 `kcal`、`protein`、`carb`、`fat` 字段。
- **测试**（`tests/recognize.test.ts`，用现有假网关）：
  - 假网关配一个 `search` 模型；第 2 轮对某一项返回 `use: "search"`；`search` 用途返回 `{"kcalPer100g":98,"proteinPer100g":5.1,"carbPer100g":4.8,"fatPer100g":6.6}`；
  - 断言最终 `items` 里这一项：`basis === "web"`、`basisLabel === "联网查询"`、`kcalPer100g === 98`、`proteinPer100g === 5.1`，且没有 `kcal` 字段；
  - 再加一个用例：`search` 返回非 JSON 时，这一项退回 `model`，标签为「估算」。
  - 同时用 `TB/dev/fake-llm.mjs` 做一次实测（它已有「联网查询这种食物」分支）：
    - 新增 `FAKE_DISH=search`，让第 2 轮对第 0 项返回 `use: "search"`；
    - 后台临时加一条 `search` 路由，识别后米饭标签为「联网查询」、每 100 克 98 千卡；
    - 测完删掉这条路由，在汇报里列出。

## 二、体验与健壮性（P2）

### [x] 3. 重试识别后 60 秒内，上一次识别的清理定时器会删掉这次的事件——代码

- **现象**：
  - HA `lib/server/recognize/bus.ts`：识别结束后 `setTimeout(() => slots.delete(mealId), 60_000)`。
  - 失败后点「重试」用的是同一个 `mealId`。`startRecognition` 新建了 slot，但没清掉旧定时器。
  - 旧定时器一到，就把新 slot 删了。这时如果用户刷新页面，`subscribe` 返回 null，事件接口会从库里拼事件。草稿状态还是 `recognizing`、`recognize_log` 为空，页面会显示「重试」三个按钮，可识别其实还在跑。
- **改法**：
  - `startRecognition` 开头，如果已有旧 slot，先 `clearTimeout(old.timer)`；
  - 清理回调改为 `if (slots.get(mealId) === slot) slots.delete(mealId)`。
- **测试**（`vi.useFakeTimers()`）：
  - 对同一个 `mealId` 依次：启动、结束、启动第二次（不结束）；
  - 推进 61 秒，断言 `subscribe(mealId, …)` 不为 null。

### [x] 4. 问答断流重做后，「查看了：…」那一行消失——代码

- **现象**：
  - HA `lib/server/ask/run.ts` 第 55–56 行：`shownText` 一直是 0，第 55 行已经把 `answer` 清空，所以第 56 行的条件 `answer.length > 0` 永远不成立。
  - 实际效果：不重新调工具，保留已经查到的工具结果，只重做最后一轮回答。`steps` 没清空，也不会重发 `step` 事件（去重时已存在）。
  - 但前端 `app/ask/AskClient.tsx` 第 88 行收到 `reset` 时把 `steps` 清成了空数组，所以重做后「查看了：…」消失，刷新后才又出现。
  - 上一轮汇报写的是「整轮重做会重新发 step/refs」，与代码不符。
- **改法**：保留现在的服务端行为，也就是不重新调工具：
  - `run.ts` 删掉 `shownText` 和第 56 行，`reset` 时只把 `answer` 清空；注释改成「保留已查到的工具结果，只重做回答」；
  - `AskClient` 收到 `reset` 时只清 `content`，不动 `steps`。
- **测试**（`tests/ask.test.ts`）：
  - 断流前已经发过一次 `step`，`reset` 后不再出现重复的 `step`；
  - 最终 `done` 前的 `refs` 事件里，仍包含断流前查到的那条依据；
  - 存库的这条回答带着这个步骤。

### [x] 5. 手机上松手时录音结束流程跑两遍——代码

- **现象**：
  - 触屏松手时，浏览器先发 `pointerup` 再发 `pointerleave`，两个都会调 `stop()`。
  - HA `components/VoiceButton.tsx` 的 `finish()` 在 `await pullRef.current()` 期间，`recording.current` 还是 `true`，所以第二次调用也会进入 `finish()`，第二次 `pull` 会覆盖 `port.onmessage`。
  - 后果：第一次的 Promise 永远不会 resolve，留下一个挂起的异步流程。这次能上传，是因为第二个回调碰巧收到了第一次的数据。
- **改法**：`finish()` 通过检查后立刻 `recording.current = false`，再 `await` 拉取数据。`teardown()` 里照旧设 `false`。
- **测试**：依赖浏览器音频接口，不写单测。在汇报里贴出改后的 `finish` 开头几行。

## 三、细节（P3）

### [x] 6. 识别视图里，换模型或空清单重试时，观察文字接着上一次往后拼——代码

- **现象**：
  - HA `pipeline.ts` 第 1 轮换模型重做、或清单为空再要一次时，新一轮的观察文字通过 `thought` 事件继续发出；
  - 前端 `setThought((t) => t + d.text)` 会把两次的文字拼在一起；
  - 存库的 `recognize_log.thought` 只有最后一次的，所以刷新前后显示的内容不一样。
- **改法**：
  - `RecognizeEvent` 的 `thought` 加可选字段 `reset?: true`；
  - 除了第一次以外，每次调用 `streamOnce` 前先发 `{ type: "thought", text: "", reset: true }`；
  - `MealClient.apply` 收到带 `reset` 的事件时，先清空观察文字。
- **测试**（`tests/recognize.test.ts`）：清单为空、重试成功的用例里，断言第二段观察文字之前有一个 `reset` 事件。

### [x] 7. 清理无用代码——代码

- HA `app/api/meals/recognize/route.ts` 第 51 行的 `fallback` 没有被使用，删掉。

---

## 四、全部完成后的自我复核（必须做）

1. **逐条复核**：把本清单 7 条的「改法」和「测试」逐条对照改过的代码，确认每一点都做了，没有遗漏，也没有改出范围。
2. **测试**：TB、HA 分别跑 `pnpm test`、`pnpm typecheck`、`pnpm build`，全部通过。
3. **界面**：记一餐（食物卡片、识别视图）和问答页，在 375、768、1024、1280、1440 五个宽度下用浏览器打开核对，没有横向滚动。
4. **行为**：
   - 第 1 条：按「浏览器验收」4 点逐一实测；
   - 第 2 条：按测试里写的假服务实测一次；
   - 第 4 条：用 `FAKE_FAIL=stream_cut` 实测，回答完整，「查看了：…」一直在。
5. **文案**：全局搜索本轮新增的界面文案，确认没有说明小字、emoji，也没有「小米」「米家」「截图」字样。
6. **收尾**：联调用过的后台路由删掉，假服务停掉，在汇报里列出恢复了哪些。

汇报时每条写明：改了哪些文件、新增了哪些测试、用什么方式复核的、复核结果。复核中发现的问题先修好再汇报。
