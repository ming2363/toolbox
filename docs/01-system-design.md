# 百宝箱（toolbox）系统设计

> 日期：2026-11-28　状态：设计已确认，待审阅
> 配套项目：健康小助手 `../health-assistant`（设计见其 `docs/01-system-design.md`）

## 1. 定位

百宝箱是个人应用的统一入口，同时是各应用共用的**认证中心**和 **AI 网关**：

- 用户在百宝箱登录一次，进入百宝箱下的任何应用都不用再登录，各应用按用户区分数据。
- 所有大模型调用经百宝箱转发，API Key 只存在百宝箱服务端，按用户扣 Token 额度。
- 首页：今日摘要卡片区 + 应用入口宫格；摘要卡片由各应用按统一接口提供。

使用人群：现阶段是本人和家人朋友，开放自由注册，以后可能对外。

## 2. 总体架构

各应用是**独立项目、独立部署**，对外用**同一个域名按路径划分**：

| 对外地址 | 服务 | 说明 |
|---|---|---|
| `https://域名/` | toolbox | 登录、首页、管理后台、AI 网关 |
| `https://域名/health/` | health-assistant | 健康小助手（Next.js `basePath: '/health'`） |
| `https://域名/fate/` | fate-ai | 知命（第三期接入） |
| `https://域名/zjh/` | golden-flower-ai | 炸金花（2026-12-29 拆成独立仓库） |

选择同域名按路径而不是子域名的原因：iPhone 上「添加到主屏幕」的网页应用打开其他域名时会弹出浏览器浮层，且登录 Cookie 与 Safari 分开；同域名下各应用都在同一个桌面应用窗口里，登录 Cookie 天然共享。

```mermaid
flowchart LR
    Phone["手机桌面图标 / 浏览器"] --> Nginx["Nginx（同一域名）"]
    Nginx -->|"/"| TB["toolbox<br/>登录 · 首页 · 后台 · AI 网关"]
    Nginx -->|"/health/"| HA["health-assistant"]
    Nginx -->|"/fate/（三期）"| FA["fate-ai"]
    HA -->|"内网：校验会话 / 调用 AI"| TB
    FA -->|"内网：校验会话 / 调用 AI"| TB
    TB -->|"本机 127.0.0.1:3003<br/>虚拟 Key"| NA["new-api<br/>真实 Key · 渠道 · 重试"]
    NA --> LLM["百炼等聚合平台<br/>文字 · 看图 · 生图 · 向量 · 精排"]
    TB -->|"直连"| ASR["豆包语音识别"]
    TB --> DB[("MySQL: toolbox 库")]
    HA --> DB2[("MySQL: health 库")]
    NA --> DB3[("MySQL: newapi 库")]
```

- 生产：Nginx 按路径转发；各服务之间通过内网地址互调（如 `http://127.0.0.1:3000`）。
- 本地开发：toolbox 的 Next.js `rewrites` 把 `/health/*` 转发到 `http://localhost:3001/health/*`，转发目标由环境变量配置，浏览器只访问 `http://localhost:3000`。

技术栈：Next.js（App Router）+ React + TypeScript + Zod + Vitest + MySQL 8（`mysql2`），与 fate-ai 一致；toolbox 与 health 共用一个 MySQL 实例，分库存放。

## 3. 模块

### 3.1 账号与会话

- 注册：用户名 + 密码 + 昵称，自由注册，注册即为普通用户（`user`）。用户名 3–20 位字母数字下划线，密码至少 8 位。
- 角色：`admin` / `user`。第一个管理员用命令行脚本 `npm run create-admin` 创建；管理员可在后台把其他用户设为管理员。
- 密码用 argon2id 哈希存储。
- 会话：登录成功生成 32 字节随机令牌，数据库只存其 SHA-256 哈希；Cookie `tb_session`，`HttpOnly; Secure; SameSite=Lax; Path=/`。
- 长期登录：会话有效期 180 天，滑动续期——toolbox 处理请求时若距上次续期超过 1 天，就把数据库中的到期时间延长到 180 天后，并重新下发 Cookie（`Max-Age` 同步刷新为 180 天）。桌面图标的 `start_url` 是 `/`，每次打开都会经过 toolbox，因此只要 180 天内打开过一次就一直保持登录。
- 退出：退出当前设备；个人中心可「退出所有设备」；管理员可禁用用户（立即使其所有会话失效）。
- 防暴力破解：同一账号 15 分钟内失败 5 次锁定 15 分钟；同一 IP 15 分钟内失败 20 次锁定 15 分钟。
- 未登录访问任何应用页面 → 跳转 `/login?redirect=<原路径>`。`redirect` 只接受以 `/` 开头、不以 `//` 开头的站内路径，防开放重定向。
- 个人中心：改昵称、改密码（改密码后其他设备会话失效）。

### 3.2 应用接入协议（给 health、fate 等子应用用）

子应用与百宝箱之间有两类调用，都走内网，需带应用凭证：请求头 `X-App-Code` + `X-App-Secret`（应用在后台登记时生成，百宝箱只存哈希）。

**会话校验**

```
POST /api/internal/auth/verify
请求：{ "sessionToken": "<从请求 Cookie tb_session 读到的值>" }
响应：{ "userId": 12, "username": "zm", "nickname": "张明", "role": "admin" }
      会话无效 → 401
```

- 子应用拿到浏览器请求后读 `tb_session`，调此接口换取用户身份；子应用可按令牌哈希缓存结果 60 秒。
- 校验接口同样会延长数据库中的会话到期时间；Cookie 只由 toolbox 下发，子应用不写 Cookie。

**AI 调用**

```
POST /api/internal/ai/chat
请求：{
  "userId": 12,
  "purpose": "vision" | "text" | "search",  // 用途，决定走哪组模型
  "model": "qwen3.7-plus",                // 可选，必须是该用途已配置的模型；不传用默认
  "messages": [...],                      // OpenAI chat 格式，图片用 data URL
  "responseFormat": "json" | "text",
  "maxTokens": 2000,
  "temperature": 0.9,                     // 可选
  "timeoutMs": 9000,                      // 可选，单次时限 1～120 秒，仅非流式
  "strictModel": false,                   // 可选，为 true 时只用 model 指定的模型，出错不换；必须带 model，仅非流式
  "webSearch": true,                      // 可选，为 false 时不挂联网搜索，仅非流式
  "extra": { "enable_thinking": false },  // 可选，还有 thinking_budget、reasoning_effort、thinking
  "stream": false
}
响应：{ "content": "...", "model": "qwen3.7-plus", "usage": { "inputTokens": 1200, "outputTokens": 300 } }   // model 为实际用的模型（可能是自动换后的）
错误：429 { "code": "GLOBAL_BUDGET_EXCEEDED" }
      502 { "code": "UPSTREAM_ERROR" }   504 { "code": "UPSTREAM_TIMEOUT" }   // 所有模型都失败才返回
      400 { "code": "MODEL_NOT_ALLOWED" }  // 传了未配置的模型

GET /api/internal/ai/models?purpose=vision
响应：{ "models": [{ "model": "qwen3.7-plus", "label": "Qwen3.7 Plus", "isDefault": true }, ...] }
```

- 百宝箱按 `purpose`（和 `model`）找到对应的供应商和模型，检查全站费用 → 调用（失败按 3.3 节自动换模型）→ 记账 → 返回。
- 子应用永远拿不到 API Key。

**首页摘要卡片**

子应用提供同域接口 `GET /<应用路径>/api/widget/today`（浏览器带 Cookie 直接请求，子应用按 3.2 校验会话），返回统一格式：

```json
{
  "title": "今日健康",
  "link": "/health",
  "items": [
    { "label": "热量", "value": 1280, "unit": "kcal", "target": 1800 },
    { "label": "体重", "value": 72.4, "unit": "kg" },
    { "label": "喝水", "value": 1250, "unit": "ml", "target": 2000 }
  ],
  "empty": "还没有健康档案"
}
```

- `items` 为空时卡片显示 `empty`（可选，缺省为「今天还没有数据」）；标题行已有应用名，卡片里不再重复。

首页按应用顺序并行请求各卡片；单个卡片失败或超时（3 秒）只隐藏该卡片，不影响首页其他部分。

### 3.3 AI 网关

**与 new-api 的分工（2026-11-29 定）**：服务器上私有化部署开源 new-api（QuantumNous/new-api），真实模型 Key 只放在 new-api 的渠道里；百宝箱网关保留，负责按用户、按应用的额度和记账，new-api 看不到具体用户。

- 凡是 new-api 能转发的用途都走 new-api：百宝箱后台只建一个供应商「new-api」，Base URL `http://127.0.0.1:3003/v1`，API Key 填 new-api 发给百宝箱的虚拟 Key；路由里的模型名填 new-api 渠道里的模型名。
- new-api 转发不了的用途，在百宝箱单独建直连供应商；非 OpenAI 格式的供应商由百宝箱按「接口类型」写适配器。目前只有语音转文字（豆包）直连。
- 当前各用途的配置：

| 用途 | 走哪里 | 模型 | 单价口径 |
|---|---|---|---|
| `vision` | new-api → 百炼 | 默认 `qwen3.7-plus`（非思考 2 / 8 元），备选 `qwen3.8-omni-flash`（0.8 / 2.7 元） | 元/百万 Token |
| `text` | new-api → 百炼 | 默认 `deepseek-v4.1-flash`（忙时 2 / 8 元，闲时 1 / 4 元），备选 `qwen3.8-flash` | 元/百万 Token |
| `search` | new-api → 百炼 | 带联网搜索的模型：new-api 里给 `qwen3.7-plus` 建一个别名（如 `qwen3.7-plus-search`），渠道「参数覆盖」加 `{"enable_search": true}`；不配也能用 | 元/百万 Token |
| `image` | new-api → 百炼 | `qwen-image-3.0-pro`，走 `/images/generations` | 元/张 |
| `asr` | 百宝箱直连豆包流式语音识别 2.0 | 资源 ID `volc.seedasr.sauc.duration` | 元/小时 |
| `embedding` | new-api → 聚合平台的多模态向量模型 | 部署后实测能通再配，不配也能用 | 元/百万 Token |
| `rerank` | new-api | 暂无调用方，不配置 | 元/百万 Token |

- 单价两边各管各的：百宝箱路由单价用于用户费用和全站上限；new-api 的倍率只用于在它自己的后台看花费。
- 虚拟 Key 在 new-api 里限定可用模型、设总额度兜底；不做 IP 限制（Docker 端口映射后来源地址是 Docker 网关），安全靠端口只绑本机加公网屏蔽 `/v1`。

- **供应商配置**：名称、接口类型（`openai` OpenAI 兼容 / `volc_asr` 豆包语音）、Base URL、API Key、可用模型列表、启用状态。API Key 用 AES-256-GCM 加密后存库，主密钥来自环境变量 `TB_MASTER_KEY`；后台列表只显示 Key 末 4 位。
- **用途路由**：`vision`（看图识别）、`text`（文字解析与建议）、`search`（联网查询）、`embedding`（多模态向量）、`rerank`（精排）、`asr`（语音转文字）、`image`（生图）。每个用途可以配多个模型（供应商 + 模型名 + 显示名 + 单价），其中一个标为默认，其余按排序作为备选。单价口径见上表：生图按张，语音按音频时长（元/小时），其余按 Token。
- **指定模型与自动换模型（2026-11-29 定）**：
  - 子应用调用时可以传 `model`（必须是该用途已配置的模型），不传用默认；子应用通过 `GET /api/internal/ai/models?purpose=` 取可选列表（模型名、显示名、是否默认），用来做用户的模型选择。
  - 上游超时、连不上或返回 5xx / 429 时，网关按「指定的模型 → 默认模型 → 其余备选」的顺序自动换下一个重试，每次都单独记账；上游返回 400 一类的请求错误不换。流式调用只在还没收到第一个字节之前换。
  - 子应用因此只在所有模型都不可用时才会收到错误。
- **语音转文字（豆包）**：浏览器录 16 kHz 单声道 16 位 WAV；百宝箱用 WebSocket 连 `bigmodel_nostream` 接口，请求头带 `X-Api-Key`（新版控制台的 APP Key）和 `X-Api-Resource-Id`（路由的模型名），先发参数包，再按 200 毫秒一包发 PCM，最后一包带结束标记，取回整段结果。费用 = 音频秒数 ÷ 3600 × 单价。
- **拍照匹配菜品**：配了 `embedding` 路由时，照片算向量找相似菜品，候选菜连同参考图交给看图模型；没配或向量调用失败时，把菜品库按使用次数取前 30 道菜名交给看图模型挑。
- **用户额度（软额度，2026-11-29 改）**：普通用户每日 Token 上限，默认 100,000（后台可改全局默认值，也可单独给某个用户设值）；管理员不限。按北京时间自然日计算。超过上限后不拦截，照常调用，账本里该次调用标记「超额」，后台用户列表的当日用量标红。
- **全站费用上限**：每日费用上限默认 20 元（后台可改），是唯一的硬拦截：当日累计费用达到上限后，普通用户的 AI 调用全部拒绝（429 `GLOBAL_BUDGET_EXCEEDED`），管理员不受限。
- **额度校验时机**：调用前检查全站费用，调用后按实际用量记账。
- **调用账本**：每次调用记录用户、应用、用途、供应商、模型、输入/输出 Token、费用、耗时、状态（成功/失败/超时）、是否超额、时间。不记录请求和响应正文。
- **超时**：上游调用超时 60 秒。

### 3.4 应用中心与首页

- 应用登记（后台）：编码、名称、图标、入口路径或外部网址、摘要卡片接口路径（可空）、排序、启用、可见角色（全部 / 仅管理员）、应用凭证（生成后只显示一次）。
- 首页：顶部今日摘要卡片区（来自有卡片接口的应用），下方应用入口宫格。
- 外部网址类入口（不接入登录的）在新窗口打开。

### 3.5 管理后台（仅 admin）

- 用户：列表、搜索、设角色、禁用/启用、单独设每日 Token 上限、查看当日用量。
- AI：供应商管理、用途路由、全局默认额度、全站每日费用上限、调用账本（按日/用户/应用汇总）。
- 应用：登记与编辑、重置凭证。

### 3.6 PWA

- 提供 `manifest.webmanifest`（`scope: "/"`，`display: "standalone"`）和各尺寸图标，安卓和 iPhone 都可「添加到主屏幕」，点图标全屏打开。
- 子应用都在 `/` 作用域内，因此只有百宝箱一个桌面图标。
- 第一期不注册会缓存页面的 Service Worker，避免缓存旧版本、干扰子应用；断网离线记录不在第一期范围。

### 3.7 手机与电脑自适应

所有页面（含各子应用）在手机和电脑上都要显示正常，统一断点：

| 宽度 | 布局 |
|---|---|
| < 768px（手机） | 单列；百宝箱首页卡片纵向堆叠、应用宫格每行 4 个；管理后台的表格改为卡片列表 |
| 768–1023px（平板） | 两列卡片；应用宫格每行 6 个 |
| ≥ 1024px（电脑） | 顶部导航栏 + 内容区最大宽度 1200px 居中；摘要卡片横排；管理后台左侧菜单 + 表格 |

- 触控目标不小于 44×44px；手机上弹窗改为底部弹出面板。
- 验收时手机（375px）、平板（768px）、电脑（1440px）三个宽度逐页检查。

### 3.8 视觉与交互风格：iOS 原生感 + 品牌红

融合 iOS 交互与公司「声学超材料平台」的红白视觉。用户主要在手机上使用，以手机为主设计，电脑端沿用同一结构。原型：`prototype/v2/`（公共样式 `assets/ios.css`、脚本 `assets/ios.js`、插画 `assets/illus/`）。

- 颜色：百宝箱与所有子应用统一品牌红 `#D0312D`；正文 `#262626`，次要文字 `#808080`，分隔线 `#E5E5E5`，底色 `#F7F7F8`，浅粉 `#FCF1F3`（选中、悬停、快捷入口卡片底）。数据图表沿用 iOS 系统色区分指标（热量红、蛋白质绿、碳水橙、脂肪 / 体重紫、睡眠青、喝水蓝）。
- 手机（主）：大标题 + 滚动后毛玻璃导航栏、底部标签栏（子应用最核心的操作放中间，做成突出的红色圆形按钮）、分组列表、底部弹出面板。
- 电脑：与手机同一套导航项（左侧栏 = 手机标签栏，中间核心按钮对应侧栏顶部的红色按钮），内容区多列利用宽屏；首页加大号提问框和常问问题，「应用」区每个子应用一张浅粉卡片（不为子应用内部功能单独放入口）；登录页左侧插画 + 右侧白色卡片；管理后台左侧栏 + 表格。
- 插画：红白、轻玻璃质感的 SVG 插画（登录、首页、问答空状态、数据导入、体检报告），不使用任何第三方品牌标志。
- 去「AI 味」：不用 emoji，图标用线条 SVG；用分组列表、分隔线和字号区分层级，不堆一样大的卡片；界面不写解释流程的说明小字。

## 4. 数据模型（toolbox 库）

| 表 | 主要字段 |
|---|---|
| `users` | id, username(唯一), password_hash, nickname, role, status(active/disabled), daily_token_limit(可空=用默认), created_at, updated_at |
| `sessions` | id, user_id, token_hash(唯一), expires_at, last_renewed_at, user_agent, ip, created_at |
| `login_attempts` | id, username, ip, success, created_at |
| `apps` | id, code(唯一), name, icon, entry_url, widget_path, sort, enabled, visible_role, secret_hash, created_at |
| `ai_providers` | id, name, kind(openai/volc_asr), base_url, api_key_enc, models(json), enabled |
| `ai_routes` | purpose(主键), provider_id, model, input_price, output_price |
| `ai_calls` | id, user_id, app_code, purpose, provider_id, model, input_tokens, output_tokens, cost, duration_ms, status, created_at |
| `settings` | key, value（default_daily_tokens、global_daily_cost_cap 等） |
| `events` | id, app, user_id(可空=匿名), name(page_view/click), path, label, props(json), created_at |
| `feedback` | id, user_id, content, status(open/done), created_at |

用户当日用量 = `ai_calls` 当日该用户 Token 合计；全站当日费用 = `ai_calls` 当日 cost 合计（建 `(user_id, created_at)`、`(created_at)` 索引）。

全站埋点：三系统客户端 `Tracker` 组件自动记录页面浏览与所有链接/按钮点击，攒批（10 条或 5 秒）上报；健康小助手/知命经各自 `/api/events` 以应用凭证转发到 `/api/internal/events` 统一落库。管理后台「数据」页提供近 7/30 天看板（PV/UV/点击、每日趋势、热门页面、高频操作）与可筛选分页的埋点明细。

留言板：`/feedback` 所有登录用户可发布（1-2000 字，每人每小时最多 5 条）并查看全站留言；管理后台「留言」页按状态筛选并标记已处理。

## 5. 分期

| 期 | toolbox 范围 |
|---|---|
| 一期 | 账号与会话、角色、PWA、首页（卡片 + 宫格）、AI 网关、应用接入协议、管理后台 |
| 二期 | 配合健康小助手的家人授权：提供按用户名查找用户的内部接口 |
| 三期 | 知命接入：知命改为必须登录，模型调用改走 AI 网关 |

上线前单独规划：域名、服务器（国内机房需 ICP 备案约 1–3 周；香港机房免备案）、HTTPS 证书与费用估算。

## 6. 测试

- 单元测试：密码哈希与校验、会话滑动续期、`redirect` 校验、额度判断、费用计算、Key 加解密。
- 接口测试：注册/登录/锁定、会话校验接口（有效/过期/禁用用户/错误凭证）、AI 网关（用假模型服务模拟成功、超时、上游报错、额度用尽、全站超限）。
- 真机验收：iPhone 与安卓「添加到主屏幕」、全屏打开、关掉后隔天再开仍是登录状态、从首页进入 `/health/` 不弹浏览器浮层。

## 7. 风险

- **iPhone 桌面应用的登录态**：iOS 主屏幕应用与 Safari 的 Cookie 分开存储，用户需要在桌面应用里登录一次；需真机确认 180 天 Cookie 不会被系统提前清除。一期开发的第一步先做最小原型在 iPhone 上验证。
- **单点故障**：toolbox 宕机则所有子应用无法校验登录、无法调用 AI；个人项目可接受，部署时配置进程守护自动重启。
