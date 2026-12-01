# 第三轮核查修复清单

> 日期：2026-11-30。来源：复核 `2026-11-29-review-fixes-2.md`（11 条）和 `2026-11-29-newapi.md` 任务 1–6 的实现。复核方式：逐条对照计划读代码，自己跑三个项目的 `pnpm test`、`pnpm typecheck`、`pnpm build`，并在浏览器里实测。
> 涉及项目：
> - TB：`/Users/zhangming/Documents/workspace/personal/toolbox`
> - HA：`/Users/zhangming/Documents/workspace/personal/health-assistant`
>
> 标注：「实测」表示已在浏览器或命令行复现；「代码」表示读代码确认，没有单独复现。

## 上一轮复核结论

- **第二轮 11 条全部按清单落实**。浏览器实测通过的有：
  - 第 2 条：今日页碳水显示 `90.7 / 270 克`；
  - 第 4 条：建档页在 768、1024、1280、1440 宽度下都没有横向滚动，右栏 380 像素，「三大营养素」在一行内；
  - 第 5 条：没有档案时，首页卡片显示「还没有健康档案　打开」，标题不再重复；
  - 第 7 条：跨过 14 天以上的空档，仍能翻到更早的记录；
  - 第 8 条：克数输入框可以删空；
  - 第 10 条：带 `?q=` 进入问答页，只建了一个会话。
- **new-api 任务 1–6 的要求都做了**。下面第 1、2 条是实现本身的缺陷，计划里没有写到。
- **测试结果**（我自己跑的）：TB 72、HA 108、FA 63 个测试通过（FA 另有 5 个跳过）；三个项目的类型检查、构建都通过。
- **页面宽度**：百宝箱首页、个人中心，以及健康小助手的今日、饮食、记一餐、问答、家人、建档、数据、周报，共 10 个页面，在 375、768、1024、1280、1440 五个宽度下都没有横向滚动。
- **没能实测的**：后台页面（需要管理员账号），包括第二轮第 6 条和 new-api 任务 1 的界面，只读了代码；家人共享面板（第 9 条）只读了代码；真实麦克风录音。

## 执行规则

- 按编号顺序修。每条改完：能写自动化测试的先写测试（先失败后通过），然后跑所在项目的 `pnpm test`、`pnpm typecheck`。
- 涉及界面的条目，改完在 375、768、1024、1280、1440 五个宽度下核对，不能有横向滚动。
- 每完成一条，把本文件对应条目标题前的 `[ ]` 改为 `[x]`。
- 修复方式与本清单一致。本轮不停下来问：确有更好的做法，仍按清单做，把建议写进汇报；无法照做时，选最接近清单的做法继续，在汇报里写明原因。
- 禁止执行 git add、git commit、git push 及其他写入 Git 历史的操作。
- 不新增、不升级依赖。

---

## 一、重要问题（P1）

### [x] 1. 豆包语音收到的服务端帧是 Blob，解码必定失败——实测

- **现象**：
  - Node 内置 `WebSocket` 的 `binaryType` 默认是 `"blob"`。本机 Node 25.8.1 实测：`new WebSocket(url).binaryType === "blob"`。
  - TB `lib/server/ai/volc-asr.ts` 的 `onmessage` 把 `e.data` 直接交给 `decodeServerFrame`。真实连接下 `e.data` 是 `Blob`，读不出字节，每次调用都会返回 502。
  - 单元测试的假连接回放的是 `Uint8Array`，所以没测出来。
- **改法**：
  - 建好连接后立即设置 `ws.binaryType = "arraybuffer"`；
  - `onmessage` 里先把 `e.data` 转成 `Uint8Array`：`ArrayBuffer` 用 `new Uint8Array(...)`，`Uint8Array` 和 `Buffer` 原样使用。其他类型打印类型名，然后抛 `HttpError(502, "UPSTREAM_ERROR")`；
  - `fail()` 里也要 `clearTimeout(timer)`。现在出错后定时器还会多挂 30 秒。
- **同时处理运行环境**：
  - 自定义请求头靠的是 Node 内置 `WebSocket` 的 `headers` 选项（undici PR #2089 加入）。Node 22 起内置 `WebSocket` 默认开启，自带的 undici 已包含这个选项。
  - 在 TB `package.json` 加 `"engines": { "node": ">=22" }`，并新建 `.npmrc` 写 `engine-strict=true`。版本不对时 `pnpm install` 会直接失败。
- **测试**（`tests/volc-asr.test.ts`）：
  - 假连接回放 `ArrayBuffer` 类型的结果帧，能正常拿到文字；
  - 断言连接时带了 5 个请求头：`X-Api-Key`、`X-Api-Resource-Id`（值等于模型名）、`X-Api-Request-Id`、`X-Api-Connect-Id`、`X-Api-Sequence: -1`；
  - 收到错误帧时抛 `UPSTREAM_ERROR`（502）；
  - `timeoutMs` 设成很小的值，没有回复时抛 `UPSTREAM_TIMEOUT`（504）；
  - 修正现有两个用例里构造结果帧的 `b.writeUInt32LE(p.length, 8)`，改成 `writeUInt32BE`。协议是大端，这两个用例现在是把长度读错了、靠 `subarray` 截断碰巧通过的。

### [x] 2. 录音 60 秒自动停止不生效——代码

- **现象**：HA `components/VoiceButton.tsx` 的 `start()` 里，`setTimeout(() => { released.current = true; stop(); }, MAX_MS)` 拿到的是本次渲染里的 `stop`。那时 `state` 还是 `"idle"`（`setState("rec")` 在后面），`stop()` 判断 `state !== "rec"` 后直接返回。所以 60 秒到了录音不会停，麦克风一直开着，直到用户松手。
- **改法**：
  - 新增 `recording = useRef(false)` 表示是否在录音：开始录音时设为 `true`，`teardown()` 时设为 `false`；
  - `stop()` 和 `finish()` 判断「是否在录音」时改读这个 ref，不再读闭包里的 `state`；`state` 只用来显示按钮。
- **测试**：这段逻辑依赖浏览器音频接口，不写单测。在汇报里贴出改后的 `start`、`stop`、`finish`，说明 60 秒定时器触发时每一步读的是哪个值。

### [x] 3. 记一餐：克数没提交就点保存，会按旧克数保存——实测 + 代码

- **现象**：
  - 实测：把「米饭」克数从 150 删空、输入 200，在输入框失焦之前，单项热量和合计都还是 150 克对应的 174 千卡；
  - 代码：`save()` 用的是 `items[].grams`，草稿 `gramDraft` 只在 `onBlur` 时写回。iOS Safari 点按钮不会让输入框失焦，输入框里是 200，点「保存」存进去的却是 150。
- **改法**（HA `app/meal/MealClient.tsx`）：
  - 抽一个纯函数 `effectiveGrams(item)`：草稿是 1–3000 之间的数字时用草稿值，否则用 `grams`；
  - 单项热量和合计都按 `effectiveGrams` 算，输入时就实时更新；
  - `save()` 先按 `commitGrams` 的规则，把所有草稿算进一个新数组，再用这个新数组校验和提交。不能依赖 `setItems` 之后的状态。
- **测试**：`effectiveGrams` 和「草稿落定」的纯函数写单测，覆盖这几种情况：草稿为空、非数字、0、3001、正常值。

## 二、体验与健壮性（P2）

### [x] 4. 饮食页：最近 14 天没有记录时，更早的记录看不到；空档期翻页点了没反应——代码 + 实测

- **现象**：
  - 代码：HA `app/food/FoodClient.tsx` 的按钮条件是 `days.length > 0 && hasOlder`。用户最近 14 天没记录、但更早有记录时，页面只显示「还没有饮食记录」，按钮不出现，第二轮第 7 条要解决的问题在这种情况下还在；
  - 实测：今天、20 天前、45 天前各有一条记录。第 2 次点「更早的记录」请求的是一段空的 14 天，页面没有任何变化，用户要再点一次才看到 45 天前的记录。
- **改法**：
  - 接口 `app/api/meals/route.ts`：带 `from` 时，把 `hasMore: boolean` 换成 `olderDate: string | null`，值是早于 `from` 的最近一条已保存记录的日期。`lib/server/repo/meals.ts` 把 `hasMealsBefore` 换成 `latestMealDateBefore(userId, from)`，用 `SELECT MAX(date) … WHERE date < ?` 实现；
  - `app/food/page.tsx`：初始加载时同样传 `olderDate`；
  - `FoodClient`：
    - 按钮只看 `olderDate` 是否为空，不再看 `days.length`；
    - 点击后加载 `olderDate − 13` 到 `olderDate` 这 14 天，然后把 `loadedFrom` 更新为 `olderDate − 13`，`olderDate` 换成这次返回的值；
    - 最近 14 天没有记录、但 `olderDate` 不为空时，空状态写「最近 14 天没有饮食记录」，下面显示按钮；两者都为空时，仍写「还没有饮食记录」。
- **测试**：改写 `tests/meals-api.test.ts` 的 3 个用例：
  - 13 天前和 40 天前各一条，`from = today−13` 时，返回的 `olderDate` 等于 40 天前那天；
  - 只有 13 天前一条时，返回 `null`；
  - 40 天前和 45 天前各一条，`from = today−13` 时，返回 40 天前那天。

### [x] 5. 录音按钮在手机上的健壮性——代码

HA `components/VoiceButton.tsx`：

- **没有处理 `pointercancel`**：手指按住时稍微滑动，浏览器会把这次按压当成滚动，只发 `pointercancel`、不发 `pointerup`，录音停不下来。按钮加上 `onPointerCancel={stop}`，样式加 `touch-action: none`。
- **退回 ScriptProcessorNode 时，存的是缓冲区引用**：`e.inputBuffer.getChannelData(0)` 返回的缓冲区在部分浏览器里会被复用，录出来全是同一块数据。改成 `getChannelData(0).slice()`。
- **AudioWorklet 节点没有接到输出**：Safari 只驱动连到 `destination` 的节点，可能录到空数据。把 Worklet 节点也接到 `actx.destination`。处理器不写输出，所以等于静音。

### [x] 6. 后台供应商和路由的接口类型校验不完整——代码

- **改供应商类型时不检查已有路由**：
  - `PATCH /api/admin/providers/[id]` 把 `kind` 改成 `volc_asr` 时，如果这个供应商已经被 `asr` 以外的用途路由使用，返回 400 `ROUTE_KIND_MISMATCH`；
  - 测试：供应商已绑定 `text` 路由时，改成 `volc_asr` 返回 400。
- **路由表单能选到不能用的供应商**：
  - TB `app/admin/ai/AiClient.tsx` 的路由表单，供应商下拉对所有用途都列出全部供应商，选错了只提示「保存失败」；
  - 改为：`asr` 列出全部供应商，其余用途只列「OpenAI 兼容」的供应商。
- 后面执行 `2026-11-29-food-recognition.md` 任务 1 重写路由（一个用途配多个模型）时，这两处校验都要保留。

### [x] 7. 语音路由选「OpenAI 兼容」供应商时，费用总是 0——代码

- **现象**：后台所有 `asr` 路由的单价都按「元/小时」填写。但 TB `lib/server/ai/gateway.ts` 的 `gatewayAsr` 只在 `volc_asr` 分支按时长算费用；`openai` 分支走 Token 计费，Token 是 0，所以费用一直是 0。
- **改法**：`openai` 分支也用 `parseWav` 取时长（健康小助手上传的一律是 16 kHz WAV），费用 = `seconds / 3600 * route.inputPrice`。`parseWav` 失败时费用记 0，转写照常进行。
- **测试**：`openai` 类型的 `asr` 路由，上传 4.5 秒的 WAV，账本费用等于 `4.5 / 3600 * 单价`。

## 三、界面细节（P3）

### [x] 8. 百宝箱首页：手机和平板宽度下，「今日 AI 用量」紧贴上一块——实测

- **现象**：
  - 宽度 375 时，主栏 `.stack` 的底边和右栏 `aside.rail` 的顶边都在 688 像素，中间没有间距；其他分区之间的间距是 20 像素；
  - 同一张卡片里，「0 Token」和「上限 100,000」挤在一起，看上去是「Token上限」。
- **改法**：
  - TB `app/page.tsx` 对应的样式：单栏布局（宽度小于 1024）时，主栏和右栏之间的间距与 `.stack` 内部的间距一致；
  - `quota-head` 在窄屏下，已用量和上限之间留出间距。
- **验收**：在 375、768、1024 宽度下，量出相邻分区的间距全部一致。

---

## 四、全部完成后的自我复核（必须做）

1. **逐条复核**：把本清单 8 条的「改法」和「测试」逐条对照改过的代码，确认每一点都做了，没有遗漏，也没有改出范围。
2. **测试**：TB、HA 分别跑 `pnpm test`、`pnpm typecheck`、`pnpm build`，全部通过。
3. **界面**：第 3、4、6、8 条涉及的页面，在 375、768、1024、1280、1440 五个宽度下用浏览器打开核对，没有横向滚动。
4. **行为**：
   - 第 3 条：在浏览器里实测输入克数时合计实时更新；
   - 第 4 条：造出「最近 14 天没有记录、40 天前和 45 天前有记录」的数据，实测按钮出现，每次点击都能加载出记录；
   - 第 8 条：实测间距一致。
5. **文案**：全局搜索本轮新增的界面文案，确认没有说明小字、emoji，也没有「小米」「米家」「截图」字样。

汇报时每条写明：改了哪些文件、新增了哪些测试、用什么方式复核的、复核结果。复核中发现的问题先修好再汇报。
