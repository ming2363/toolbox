<div align="center">

# 🧰 toolbox · 百宝箱

**🔑 个人应用的统一入口、登录中心和 AI 网关**

登录一次，进所有自己的应用；模型的 Key 只放在这里，按人记账。

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Node](https://img.shields.io/badge/Node-≥22-339933?logo=node.js)](https://nodejs.org/)
[![MySQL](https://img.shields.io/badge/MySQL-8-4479A1?logo=mysql)](https://www.mysql.com/)
[![Tests](https://img.shields.io/badge/Vitest-95%20passed-6E9F18)](tests)

[🔗 它怎么串起来](#-它怎么串起来) · [🧩 模块](#-模块) · [🤖 AI 网关](#-ai-网关) · [💬 后台长什么样](#-后台长什么样) · [🚀 本地运行](#-本地运行) · [🧪 测试](#-测试) · [🗺️ 部署](#️-部署) · [⚠️ 说明](#️-说明)

<br/>

<img src="assets/hero.png" alt="百宝箱：登录一次，进所有自己的应用；模型的 Key 只放在这里，按人记账" width="720"/>

</div>

---

## ✨ 为什么做这个

🧑‍💻 自己写的网页应用越攒越多，每个都做一遍登录、每个都塞一份模型 Key，既重复又不好管：谁用了多少 Token、这个月花了多少钱，散在各处说不清。

📐 百宝箱把这些横切的事收到一个地方：

- 🔐 **只登录一次**：在百宝箱登录，下面每个应用都认这个会话，应用按用户隔离数据，不用各自做账号系统
- 🔑 **Key 只存一处**：子应用不碰任何模型 Key，所有调用经百宝箱转发，按用户、按应用、按用途记账
- 💰 **额度管得住**：每人每天有 Token 额度（软额度，超了照用但标红），全站每天有费用上限（硬拦截），后台一眼看到谁用了多少
- 🏠 **首页是入口**：今日摘要卡片 + 应用宫格，手机上添加到主屏幕就是一个 App

使用人群是本人和家人朋友，开放注册；以后也许对外。

## 🔗 它怎么串起来

各应用是独立项目、独立部署，对外用**同一个域名按路径划分**，而不是子域名——因为 iPhone「添加到主屏幕」的网页应用跨域名会弹浏览器浮层，Cookie 也和 Safari 分开；同域名下登录状态天然共享。

```mermaid
flowchart LR
    Phone["📱 手机桌面图标 / 浏览器"] --> Nginx["Nginx（同一域名）"]
    Nginx -->|"/"| TB["🧰 toolbox<br/>登录 · 首页 · 后台 · AI 网关"]
    Nginx -->|"/health/"| HA["🏥 health-assistant"]
    Nginx -->|"/fate/"| FA["🔮 fate-ai"]
    Nginx -->|"/zjh/"| GF["🃏 golden-flower-ai"]
    HA -->|"内网：校验会话 / 调用 AI"| TB
    FA -->|"内网：校验会话 / 调用 AI"| TB
    GF -->|"内网：校验会话 / 调用 AI"| TB
    TB -->|"OpenAI 兼容<br/>虚拟 Key"| NA["new-api<br/>真实 Key · 渠道"]
    NA --> LLM["百炼等平台<br/>文字 · 看图 · 向量"]
    TB -->|"直连"| ASR["豆包语音识别"]
    TB --> DB[("MySQL · toolbox 库")]
    HA --> DB2[("MySQL · health 库")]
```

子应用接入只需要三步：读 `tb_session` Cookie → 调 `/api/internal/auth/verify` 换身份 → 调 `/api/internal/ai/chat` 用模型。接口协议见 [docs/01-system-design.md](docs/01-system-design.md) 3.2 节。

## 🧩 模块

| 模块 | 做什么 |
|---|---|
| **账号与会话** | 账号密码注册登录，argon2id 哈希；90 天滑动续期，每次有效访问都重下发 Cookie；`admin` / `user` 两种角色 |
| **应用接入协议** | 内网校验会话、内网调用 AI、首页卡片接口；每个应用有凭证，摘要卡片由各应用按统一格式提供 |
| **AI 网关** | 多供应商、多模型、按用途路由、自动换模型、用户额度和全站费用上限、调用账本 |
| **应用中心与首页** | 后台登记应用（编码、图标、入口、可见角色、排序）；首页并行拉各应用的今日摘要卡片，单卡失败只隐藏这一张 |
| **管理后台** | 用户（角色、单人额度、当日用量）、应用、供应商、路由、调用记录 |
| **PWA** | `manifest.webmanifest`，手机可添加到主屏幕 |

### 🔐 会话怎么续

```mermaid
sequenceDiagram
    actor 你
    participant 浏览器
    participant TB as toolbox
    participant HA as health-assistant
    你->>浏览器: 在百宝箱登录
    浏览器->>TB: 账号密码
    TB-->>浏览器: Set-Cookie tb_session（90 天）
    你->>浏览器: 打开 /health/
    浏览器->>HA: 带上同一个 Cookie
    HA->>TB: 内网校验会话
    TB-->>HA: 用户身份
    HA-->>浏览器: 该用户的页面
    Note over TB: 超过 1 天未续期时顺带续到 90 天后
```

## 🤖 AI 网关

🧠 网关管的是「谁能用、用了多少、花了多少」，真实 Key 放在 new-api 里。

| 用途 | 默认模型 | 说明 |
|---|---|---|
| `vision` 看图 | `qwen3.7-plus` | 识别食物、读取截图 |
| `text` 文字 | `deepseek-v4.1-flash` | 解析、建议、问答 |
| `search` 联网 | `qwen3.7-plus` + `enable_search` | 不配也能用，调用方退回估算 |
| `embedding` 向量 | 部署后实测再配 | 拍照匹配菜品 |
| `asr` 语音转文字 | 豆包流式识别 2.0（直连） | 按音频时长计费 |

- **自动换模型**：上游超时、连不上、5xx / 429 时按「指定的 → 默认 → 其余备选」换下一个重试，每次单独记账；400 一类的请求错误不换。
- **软额度**：普通用户每天 100,000 Token（后台可改，也可单人设），超了照常调用，账本标「超额」，后台用户列表标红。
- **硬上限**：全站每日费用上限默认 20 元，到了就拒绝普通用户的 AI 调用（`429 GLOBAL_BUDGET_EXCEEDED`），管理员不受限。
- **账本**：每次调用记用户、应用、用途、模型、Token、费用、耗时、状态、是否超额；不记请求和响应正文。
- **Key 加密**：供应商 Key 用 AES-256-GCM 加密存库，主密钥来自 `TB_MASTER_KEY`；后台只显示末 4 位。

## 🚀 本地运行

```bash
git clone https://github.com/ming2363/toolbox.git
cd toolbox
pnpm install
cp .env.example .env          # 填 MySQL 连接和 TB_MASTER_KEY
pnpm db:up                    # Docker 起本机 MySQL 8（端口 3307）
pnpm migrate                  # 建表
pnpm create-admin             # 建一个管理员
pnpm dev                      # http://localhost:3000
```

🔍 浏览器只访问 `http://localhost:3000`：健康小助手跑在 3001，由 toolbox 的 `rewrites` 把 `/health/*` 转发过去，和生产环境 Nginx 的路径划分一致。

本地不带真实 Key 调 AI 链路：`node dev/fake-llm.mjs` 起一个假模型服务（4010），后台把供应商 Base URL 指到 `http://127.0.0.1:4010/v1` 即可。它按提示词关键字返回固定 JSON，支持用环境变量模拟各种异常（`FAKE_FAIL=round1_bad_json|round2_error|stream_cut`、`FAKE_DISH=kungpao|search`、`FAKE_IMPORT=sleep|activity|heart`）。

## 🧪 测试

```bash
pnpm test         # Vitest，集成测试用 .env.test 指向的测试库
pnpm typecheck
pnpm build
```

| 测试文件 | 覆盖 |
|---|---|
| `tests/auth.test.ts` | 注册登录、会话续期、角色 |
| `tests/gateway*.test.ts` | 路由解析、自动换模型、额度、记账、Key 加密 |
| `tests/internal.test.ts` | 子应用接入协议 |
| `tests/apps.test.ts` | 应用登记与首页卡片 |

## 💬 后台长什么样

🛠️ 管理后台把「谁能用、用了多少、钱花在哪」放在几张表里：

| 页面 | 看到什么 |
|---|---|
| **用户** | 角色、单人 Token 额度（不填用全局默认）、当日用量（超额标红） |
| **AI · 供应商** | 名称、接口类型、Base URL、Key 末 4 位、可用模型、启用 |
| **AI · 路由** | 按用途分组：每个用途配多个模型，一个默认，其余备选，带单价 |
| **AI · 调用记录** | 每次调用的用户、应用、用途、模型、Token、费用、耗时、状态、是否超额 |

### 一个子应用接入的最小样子

```ts
// 1. 读 Cookie，去百宝箱换身份
const me = await fetch(`${TOOLBOX}/api/internal/auth/verify`, {
  method: "POST", headers: internalHeaders(), body: JSON.stringify({ sessionToken }),
}).then(r => r.json());

// 2. 用模型：不传 model 就走路由默认，上游出错网关自动换下一个
const out = await fetch(`${TOOLBOX}/api/internal/ai/chat`, {
  method: "POST", headers: internalHeaders(), body: JSON.stringify({
    userId: me.userId, purpose: "vision", responseFormat: "json", messages,
  }),
}).then(r => r.json());
```

💡 每次调用的 Token 和费用都记在账本里，子应用不用自己算额度；用户在应用里选的模型名，直接透传给网关的 `model` 字段即可。

## 🗺️ 部署

见 [docs/DEPLOY.md](docs/DEPLOY.md)：单机 Docker MySQL + `pnpm build && pnpm start`，Nginx 按路径转发（示例配置在 `deploy/nginx.conf.example`）。生产环境 Nginx 必须设 `X-Real-IP`，否则调用记录里拿不到真实地址。

## 📁 目录

```
toolbox/
├── 📜 app/                     # 页面与接口（App Router）
│   ├── 🏠 page.tsx             # 首页：今日摘要卡片 + 应用宫格
│   ├── 🔐 login/               # 登录注册
│   ├── 👤 me/                  # 个人中心：今日 AI 用量
│   └── 🛠️ admin/               # 管理后台：用户、应用、AI
├── 📂 lib/server/
│   ├── 🔑 auth/                # 会话、Cookie、密码哈希
│   ├── 🧠 ai/                  # 网关：路由、换模型、额度、记账、豆包语音
│   └── 🔌 internal.ts          # 给子应用用的内网接口
├── 🗄️ db/migrations/           # 4 个迁移脚本
├── 🧪 tests/                   # 95 个测试
├── 🎭 dev/fake-llm.mjs         # 本地假模型服务
├── 📄 docs/                    # 系统设计、部署、巡检与修复清单
└── 🎨 prototype/               # 静态交互原型（纯 HTML）
```

## ⚠️ 说明

- 🙋 **个人项目**：作者为自己和家人朋友做的，按「现状」提供，不保证效果，不承诺维护、更新或答疑。
- 🔒 **自己部署自己负责**：登录、额度、Key 加密都做了，但生产环境的 HTTPS、备份、访问控制需要部署者自己配好。
- 🔑 **不要提交 Key**：`.env` 已在 `.gitignore` 里；供应商 Key 存库前用 `TB_MASTER_KEY` 加密，主密钥丢了就只能重填。
- 📊 **食物与模型价格**：子应用里用到的模型单价请在后台按实际情况填，本仓库不含任何真实 Key 或价格承诺。
- 🧪 **测试数据**：`tests/` 里的集成测试会建表、写测试库，请用 `.env.test` 指向一个可以随时清空的库。

## 📄 许可证

📜 [MIT](LICENSE) © 2026 ming2363

## 🙏 致谢

💡 项目结构和技术选型沿用了作者另一个项目 [fate-ai](https://github.com/ming2363/fate-ai)；网关前面的渠道层用的是开源的 [new-api](https://github.com/QuantumNous/new-api)，让真实 Key 集中管理、随时换渠道。
