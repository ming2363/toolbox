# 部署说明

五个应用跑在同一台服务器，Nginx 按路径转发到同一域名，登录 Cookie 共享。配置模板见 `deploy/nginx.conf.example`，`proxy_params` 需包含 Host、X-Real-IP、X-Forwarded-For、X-Forwarded-Proto、X-Forwarded-Host。其中 `X-Real-IP` 必须写成 `proxy_set_header X-Real-IP $remote_addr;`：登录按 IP 锁定读的是这个头，`X-Forwarded-For` 的第一段由客户端控制，不能当作真实地址。域名、服务器与备案在部署前另行确定。

## 服务与启动命令

| 服务 | 目录 | 端口 | 启动 |
| --- | --- | --- | --- |
| 百宝箱 | toolbox | 3000 | `pnpm build && pnpm start` |
| 健康小助手 | health-assistant | 3001 | `pnpm build && pnpm start` |
| 知命 | fate-ai | 3002 | `pnpm build && pnpm start` |
| 炸金花 | golden-flower-ai | 3005 | `pnpm migrate && pnpm build && pnpm start` |
| PMP 练题 | pmp-practice | 3006 | `pnpm migrate && pnpm questions && pnpm build && pnpm start` |
| 知命报告 Worker | fate-ai | 无 | systemd，单元文件沿用 fate-ai 的 `ops/fate-worker.service` |

## 环境变量

百宝箱 `.env`：

- `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`、`MYSQL_PASSWORD`、`MYSQL_DATABASE=toolbox`
- `TB_MASTER_KEY`：32 字节十六进制，用于加密模型 API Key，生成方式见 `.env.example`
- `COOKIE_SECURE=true`
- 不设置 `HEALTH_DEV_ORIGIN`、`FATE_DEV_ORIGIN`、`ZJH_DEV_ORIGIN`

健康小助手 `.env`：

- `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`、`MYSQL_PASSWORD`、`MYSQL_DATABASE=health`
- `TOOLBOX_INTERNAL_URL=http://127.0.0.1:3000`
- `TOOLBOX_APP_CODE=health`、`TOOLBOX_APP_SECRET`：在百宝箱后台重置凭证后填入
- `UPLOAD_DIR=./data/uploads`
- `COOKIE_SECURE=true`

炸金花 `.env`：

- `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`、`MYSQL_PASSWORD`、`MYSQL_DATABASE=golden_flower`
- `NEXT_PUBLIC_BASE_PATH=/zjh`：构建时生效
- `TOOLBOX_INTERNAL_URL=http://127.0.0.1:3000`、`TOOLBOX_APP_CODE=zjh`、`TOOLBOX_APP_SECRET`

知命 `.env`：

- `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`、`MYSQL_PASSWORD`、`MYSQL_DATABASE`
- `ADMIN_API_TOKEN`、`READING_MODE`、`IP_REGION_DATA_DIR`
- `NEXT_PUBLIC_BASE_PATH=/fate`
- `TOOLBOX_INTERNAL_URL=http://127.0.0.1:3000`、`TOOLBOX_APP_CODE=fate`、`TOOLBOX_APP_SECRET`
- `DAILY_MODEL_BUDGET_CNY`、`IMAGE_PRICE_CNY`、`IMAGE_PRICE_VERSION`
- `MODEL_TEXT_CONCURRENCY`、`MODEL_IMAGE_CONCURRENCY`、`MBTI_CACHE_DIR`、`MBTI_CACHE_DAYS`
- `TRUST_PROXY_HEADERS=true`：部署在可信反向代理后，日志才记录真实访问 IP
- 知命报告 Worker 的运行变量放在 `/etc/fate-ai/runtime.env`，由 systemd `EnvironmentFile` 读取

## MySQL 8 建库与迁移

```sql
CREATE DATABASE toolbox CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE health CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE fate CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

库名以各自 `.env` 的 `MYSQL_DATABASE` 为准。迁移命令：

- 百宝箱：`pnpm migrate`
- 健康小助手：`pnpm migrate`，然后 `pnpm foodlib:import` 导入公共食物库（约 2.4 万条，十几秒；食物库数据更新后重跑）
- 知命：新库执行 `db/schema.sql`；已有库按序执行 `db/migrations/` 下的迁移文件，各执行一次

迁移不在应用启动时自动执行。

## new-api（模型渠道与真实 Key）

真实模型 Key 只放在 new-api 里，百宝箱用 new-api 发的虚拟 Key 调用。分工见 `docs/01-system-design.md` 3.3 节。不接 Redis，单机用内存缓存。

**版本**：`calciumion/new-api:v1.0.0-rc.52`（2026-11-27 发布的最新版）。固定版本号，不用 `latest`；升级时先看 Release 说明再手动改版本号。

**建库与账号**（与三个应用共用同一个 MySQL 实例，账号只能访问 `newapi` 库）：

```sql
CREATE DATABASE newapi CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'newapi'@'<来源地址>' IDENTIFIED BY '<随机强密码>';
GRANT ALL PRIVILEGES ON newapi.* TO 'newapi'@'<来源地址>';
```

`<来源地址>` 按 MySQL 的部署方式填：同一 Docker 网络内填该网络网段（如 `172.18.%`），MySQL 装在宿主机上填 Docker 网关地址。

**启动**：

```bash
docker run -d --name new-api --restart always \
  -p 127.0.0.1:3003:3000 \
  -e SQL_DSN='newapi:<密码>@tcp(<MySQL 地址>:<端口>)/newapi' \
  -e SESSION_SECRET='<随机 32 字节十六进制，固定不变>' \
  -e TZ=Asia/Shanghai \
  -v /opt/new-api/data:/data \
  calciumion/new-api:v1.0.0-rc.52
```

- 端口只绑 `127.0.0.1`，宿主机 3000 已被百宝箱占用，所以映射到 3003。
- `SESSION_SECRET` 不设或每次变化，重启后后台登录全部失效。
- `<MySQL 地址>`：MySQL 在 Docker 里就加 `--network <同一网络>` 并填容器名；MySQL 在宿主机上就加 `--add-host=host.docker.internal:host-gateway` 并填 `host.docker.internal`。
- 不设置 `REDIS_CONN_STRING`。

**后台访问**：子域名 `ai.<域名>`，HTTPS，公网屏蔽模型接口。new-api 不支持挂在子路径下。百宝箱走本机 `127.0.0.1:3003`，不经过这个子域名。

```nginx
server {
    listen 443 ssl;
    server_name ai.<域名>;
    # 证书配置同主站
    location ~ ^/(v1|v1beta)/ { return 403; }
    location / {
        proxy_pass http://127.0.0.1:3003;
        include proxy_params;
    }
}
```

**部署后在 new-api 页面上配置**（不写代码）：

1. 首次打开后台，按初始化页面设管理员账号，用强密码；后台有两步验证就开启。
2. 渠道：百炼一个渠道（文字、看图、生图），以后接的聚合平台各一个渠道；填真实 Key 和可用模型。看图至少开 `qwen3.7-plus`、`qwen3.8-omni-flash`，文字开 `deepseek-v4.1-flash`、`qwen3.8-flash`。
   - 联网查询（可选）：再建一个百炼渠道，模型填 `qwen3.7-plus-search`，「模型重定向」把它映射到 `qwen3.7-plus`，「参数覆盖」填 `{"enable_search": true}`。建好后用 curl 问一个需要联网的问题（如某连锁店某款饮品的热量），确认回答里有搜索到的内容再配百宝箱的 `search` 路由。
3. 令牌：给百宝箱建一个虚拟 Key，限定可用模型，设总额度兜底，不设 IP 限制。
4. 设置：开启日志定期清理（保留 30 天），不记录请求和响应内容；按需填模型倍率。
5. 回到百宝箱后台：供应商「new-api」填 `http://127.0.0.1:3003/v1` 和虚拟 Key；每个用途添加模型（模型名、显示名、单价），并标一个默认：看图默认 `qwen3.7-plus`，文字默认 `deepseek-v4.1-flash`，`search` 只配 `qwen3.7-plus-search`。单价以百炼控制台当时的价格为准。豆包语音单独建一个「豆包语音」供应商（接口类型 `volc_asr`，Base URL `wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_nostream`，API Key 填火山新版控制台的 APP Key），`asr` 路由的模型填 `volc.seedasr.sauc.duration`，单价按元/小时。

**向量模型实测**：在聚合平台挑一个便宜的多模态向量模型配进 new-api 后，先用 curl 带一张图片调 `http://127.0.0.1:3003/v1/embeddings` 确认能返回向量，再在百宝箱配 `embedding` 路由；不通就不配，拍照匹配菜品自动按菜名匹配。

## 上传目录持久化与备份

健康小助手的上传文件在 `health-assistant/data/uploads`（`UPLOAD_DIR`），目录需挂在持久化卷上。备份范围：

- 三个应用的 MySQL 库和 `newapi` 库：每日全量备份，保留异机副本（`newapi` 库里有真实 Key，备份文件只放在自己能访问的地方）
- `health-assistant/data/uploads`：与数据库备份同周期，恢复时与数据库一起恢复
- 知命 `.data/mbti` 为缓存，丢失后自动重建，不需要备份

## 发版记录

| 时间 | 服务 | 版本 | 提交 | 改动 | 方式 | 结果 |
|---|---|---|---|---|---|---|
| 2026-12-30 | toolbox | 74a0f61 → 7dd23ce | 7dd23ce | 首页新增 PMP 练题入口；应用表登记 `pmp`（仅管理员可见） | git archive + docker compose；回滚用镜像 `toolbox:before-pmp`、代码 `src.before-pmp` | 已上线，登录后验收通过 |
