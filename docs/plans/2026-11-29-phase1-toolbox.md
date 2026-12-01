# 百宝箱（toolbox）一期实现计划

> **给执行代理：** 必须使用子技能 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 按任务逐个执行。步骤用复选框（`- [ ]`）跟踪。

**目标：** 实现百宝箱一期：账号与 90 天滑动会话、角色、首页、个人中心、管理后台、AI 网关（文字 / 看图 / 向量 / 精排 / 语音转文字）、给子应用用的内部接口，以及 PWA 外壳。完成后能在本机与健康小助手（`/health`）联调。

**架构：** 一个 Next.js 16 App Router 项目，服务端逻辑放在 `lib/server/`（纯函数 + 仓储，可单测），HTTP 入口放在 `app/api/**/route.ts`。会话存 MySQL，Cookie `tb_session` 只存随机令牌；子应用经内网接口校验会话、调用 AI。大模型全部走外部 OpenAI 兼容接口，Key 用 AES-256-GCM 加密存库。

**技术栈：** Node.js ≥ 24、pnpm、Next.js 16.3.x、React 19、TypeScript 5.9、Zod 4、Vitest 3、mysql2 3.x、`@node-rs/argon2`、Docker（本机 MySQL 8.4）。

**依据：** `docs/01-system-design.md`（第 3 节各模块、第 3.7/3.8 节界面规范、第 4 节数据模型）；界面以 `prototype/v2/` 为准。

## 全局约束

- 目录约定与 fate-ai 一致：根目录下 `app/`、`components/`、`lib/`、`db/`、`scripts/`、`tests/`，路径别名 `@/*` → `./*`。
- 代码注释、界面文案、文档一律简体中文；界面不写预告流程、解释后果的说明小字；不用 emoji，图标用线条 SVG。
- 品牌色 `#D0312D`，样式从 `prototype/v2/assets/ios.css` 复制为 `app/ios.css`，类名保持一致。
- 手机优先，必须在 375px、768px、1440px 三个宽度下显示正常、无横向滚动。
- 会话：Cookie 名 `tb_session`，`HttpOnly; Secure（生产）; SameSite=Lax; Path=/`，有效期 90 天，距上次续期超过 1 天才续期。
- 防暴力破解：同一账号 15 分钟内失败 5 次锁定 15 分钟；同一 IP 15 分钟内失败 20 次锁定 15 分钟。
- 默认每日 Token 上限 100000（普通用户），管理员不限；全站每日费用上限默认 20 元；日界按北京时间（数据库连接时区 `+08:00`）。
- 上游 AI 调用超时 60 秒；内部接口凭证请求头 `X-App-Code` + `X-App-Secret`。
- 本机端口：toolbox 3000、health 3001、MySQL 3307。
- **Git：用户规定未经明确要求不得执行 `git add`/`git commit`/`git push`。** 本计划中每个任务结尾的「检查点」只运行测试和类型检查，不做提交。

## 文件结构

```
toolbox/
  package.json  tsconfig.json  next.config.ts  vitest.config.ts  .env.example
  dev/docker-compose.yml          # 本机 MySQL 8.4（同时建 toolbox / health 及测试库）
  dev/mysql-init/01-dbs.sql
  db/migrations/001_init.sql      # 一期全部表
  scripts/migrate.mjs             # 迁移执行器（toolbox 与 health 共用同一写法）
  scripts/create-admin.ts         # 创建第一个管理员
  lib/server/
    env.ts          # 环境变量校验
    db.ts           # mysql2 连接池
    time.ts         # 北京时间日期工具
    errors.ts       # HttpError 与 JSON 响应工具
    auth/password.ts  auth/session.ts  auth/cookies.ts  auth/rate-limit.ts  auth/redirect.ts  auth/current.ts
    users.ts        # 用户仓储
    crypto/secret-box.ts
    ai/repo.ts      # 供应商、用途路由、设置
    ai/quota.ts     # 额度与费用
    ai/ledger.ts    # 调用账本
    ai/upstream.ts  # OpenAI 兼容上游客户端
    ai/gateway.ts   # 编排：额度 → 路由 → 上游 → 记账
    apps.ts         # 应用登记与凭证
    internal.ts     # 内部接口凭证校验
  app/
    layout.tsx  ios.css  manifest.webmanifest/route.ts
    login/page.tsx  page.tsx（首页）  me/page.tsx  admin/{users,ai,apps}/page.tsx
    api/auth/{register,login,logout,logout-all,touch}/route.ts
    api/me/route.ts  api/me/password/route.ts
    api/internal/auth/verify/route.ts
    api/internal/ai/{chat,embed,rerank,asr}/route.ts
    api/admin/users/route.ts  api/admin/users/[id]/route.ts
    api/admin/providers/route.ts  api/admin/providers/[id]/route.ts
    api/admin/routes/route.ts  api/admin/settings/route.ts  api/admin/calls/route.ts
    api/admin/apps/route.ts  api/admin/apps/[id]/route.ts  api/admin/apps/[id]/secret/route.ts
    api/home/route.ts           # 首页聚合（AI 用量、应用列表）
  components/  Shell.tsx  Sidebar.tsx  TabBar.tsx  Sheet.tsx  SessionKeeper.tsx  Icons.tsx
  tests/  helpers/db.ts  helpers/fake-upstream.ts  *.test.ts
```

---

### 任务 1：项目脚手架、本机 MySQL 与迁移

**Files:**
- Create: `package.json`、`tsconfig.json`、`next.config.ts`、`vitest.config.ts`、`.env.example`、`dev/docker-compose.yml`、`dev/mysql-init/01-dbs.sql`、`db/migrations/001_init.sql`、`scripts/migrate.mjs`、`lib/server/env.ts`、`lib/server/db.ts`、`lib/server/time.ts`、`lib/server/errors.ts`、`tests/helpers/db.ts`
- Test: `tests/migrate.test.ts`

**Interfaces:**
- Produces: `database(): Pool`；`today(): string`（`YYYY-MM-DD`，北京时间）；`HttpError(status, code, message?)`、`json(data, init?)`、`errorResponse(e)`；测试工具 `resetDb(): Promise<void>`（清空所有业务表）。

- [x] **Step 1：写配置文件**

`package.json`：
```json
{
  "name": "toolbox",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev -p 3000",
    "build": "next build",
    "start": "next start -p 3000",
    "db:up": "docker compose -f dev/docker-compose.yml up -d",
    "migrate": "node --env-file=.env scripts/migrate.mjs",
    "migrate:test": "node --env-file=.env.test scripts/migrate.mjs",
    "create-admin": "node --env-file=.env --experimental-transform-types scripts/create-admin.ts",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "@node-rs/argon2": "^2.0.2",
    "mysql2": "^3.24.4",
    "next": "16.3.6",
    "react": "^19.3.0",
    "react-dom": "^19.3.0",
    "zod": "4.6.5"
  },
  "devDependencies": {
    "@types/node": "^24.13.6",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "typescript": "5.9.2",
    "vitest": "3.2.4"
  }
}
```

`tsconfig.json`：与 `/Users/zhangming/Documents/workspace/personal/fate-ai/tsconfig.json` 完全相同（复制）。

`vitest.config.ts`：
```ts
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(".") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/helpers/env.ts"],
    fileParallelism: false, // 集成测试共用同一个测试库，串行执行
  },
});
```

`next.config.ts`（本机开发把 `/health` 转发给健康小助手；生产由 Nginx 按路径转发，不设 `HEALTH_DEV_ORIGIN`）：
```ts
import type { NextConfig } from "next";

const healthOrigin = process.env.HEALTH_DEV_ORIGIN; // 例如 http://localhost:3001

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2"],
  async rewrites() {
    if (!healthOrigin) return [];
    return [{ source: "/health/:path*", destination: `${healthOrigin}/health/:path*` }];
  },
};

export default nextConfig;
```

`.env.example`（复制为 `.env` 与 `.env.test`，测试库把 `MYSQL_DATABASE` 改为 `toolbox_test`）：
```
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3307
MYSQL_USER=root
MYSQL_PASSWORD=devpass
MYSQL_DATABASE=toolbox
# 32 字节十六进制，用于加密模型 API Key：node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
TB_MASTER_KEY=
HEALTH_DEV_ORIGIN=http://localhost:3001
COOKIE_SECURE=false
```

`dev/docker-compose.yml`：
```yaml
services:
  mysql:
    image: mysql:8.4
    container_name: toolbox-mysql
    environment:
      MYSQL_ROOT_PASSWORD: devpass
      TZ: Asia/Shanghai
    command: ["--character-set-server=utf8mb4", "--collation-server=utf8mb4_0900_ai_ci", "--default-time-zone=+08:00"]
    ports: ["3307:3306"]
    volumes:
      - toolbox-mysql:/var/lib/mysql
      - ./mysql-init:/docker-entrypoint-initdb.d:ro
volumes:
  toolbox-mysql:
```

`dev/mysql-init/01-dbs.sql`：
```sql
CREATE DATABASE IF NOT EXISTS toolbox;
CREATE DATABASE IF NOT EXISTS toolbox_test;
CREATE DATABASE IF NOT EXISTS health;
CREATE DATABASE IF NOT EXISTS health_test;
```

- [x] **Step 2：写一期全部表**

`db/migrations/001_init.sql`：
```sql
CREATE TABLE users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  nickname VARCHAR(32) NOT NULL,
  role ENUM('admin','user') NOT NULL DEFAULT 'user',
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  daily_token_limit INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_username (username)
);

CREATE TABLE sessions (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  last_renewed_at DATETIME NOT NULL,
  user_agent VARCHAR(255) NULL,
  ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_token (token_hash),
  KEY idx_user (user_id)
);

CREATE TABLE login_attempts (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username VARCHAR(20) NOT NULL,
  ip VARCHAR(64) NOT NULL,
  success TINYINT(1) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_time (username, created_at),
  KEY idx_ip_time (ip, created_at)
);

CREATE TABLE apps (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(32) NOT NULL,
  icon VARCHAR(32) NOT NULL DEFAULT 'heart',
  entry_url VARCHAR(255) NOT NULL,
  widget_path VARCHAR(255) NULL,
  description VARCHAR(64) NOT NULL DEFAULT '',
  sort INT NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  visible_role ENUM('all','admin') NOT NULL DEFAULT 'all',
  secret_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_code (code)
);

CREATE TABLE ai_providers (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL,
  base_url VARCHAR(255) NOT NULL,
  api_key_enc TEXT NOT NULL,
  api_key_last4 CHAR(4) NOT NULL,
  models JSON NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE ai_routes (
  purpose ENUM('text','vision','embedding','rerank','asr') PRIMARY KEY,
  provider_id BIGINT UNSIGNED NOT NULL,
  model VARCHAR(128) NOT NULL,
  input_price DECIMAL(10,4) NOT NULL DEFAULT 0,
  output_price DECIMAL(10,4) NOT NULL DEFAULT 0
);

CREATE TABLE ai_calls (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  app_code VARCHAR(32) NOT NULL,
  purpose VARCHAR(16) NOT NULL,
  provider_id BIGINT UNSIGNED NULL,
  model VARCHAR(128) NOT NULL,
  input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  output_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  cost DECIMAL(12,6) NOT NULL DEFAULT 0,
  duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('ok','error','timeout') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_time (user_id, created_at),
  KEY idx_time (created_at)
);

CREATE TABLE settings (
  k VARCHAR(64) PRIMARY KEY,
  v VARCHAR(255) NOT NULL
);

INSERT INTO settings (k, v) VALUES ('default_daily_tokens', '100000'), ('global_daily_cost_cap', '20');
INSERT INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES
  ('health', '健康小助手', 'heart', '/health', '/health/api/widget/today', '饮食、问答与健康数据', 10),
  ('fate', '知命', 'compass', '/fate', NULL, '即将接入', 20);
UPDATE apps SET enabled = 0 WHERE code = 'fate';
```

- [x] **Step 3：写迁移执行器**

`scripts/migrate.mjs`：
```js
// 按文件名顺序执行 db/migrations/*.sql，已执行的记录在 schema_migrations 表
import fs from "node:fs/promises";
import path from "node:path";
import mysql from "mysql2/promise";

const dir = path.resolve("db/migrations");
const conn = await mysql.createConnection({
  host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE, multipleStatements: true, timezone: "+08:00",
});
await conn.query("CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(128) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)");
const [rows] = await conn.query("SELECT name FROM schema_migrations");
const done = new Set(rows.map((r) => r.name));
for (const file of (await fs.readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(file)) continue;
  await conn.query(await fs.readFile(path.join(dir, file), "utf8"));
  await conn.query("INSERT INTO schema_migrations (name) VALUES (?)", [file]);
  console.log(`已执行 ${file}`);
}
await conn.end();
```

- [x] **Step 4：写服务端基础模块**

`lib/server/env.ts`：
```ts
import { z } from "zod";

// 运行时环境变量；缺少时直接抛错，避免带病启动
const schema = z.object({
  MYSQL_HOST: z.string().min(1),
  MYSQL_PORT: z.coerce.number().default(3306),
  MYSQL_USER: z.string().min(1),
  MYSQL_PASSWORD: z.string().default(""),
  MYSQL_DATABASE: z.string().min(1),
  TB_MASTER_KEY: z.string().regex(/^[0-9a-f]{64}$/, "TB_MASTER_KEY 必须是 64 位十六进制"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("true"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
```

`lib/server/db.ts`：
```ts
import mysql from "mysql2";
import type { Pool } from "mysql2/promise";
import { env } from "./env";

let pool: Pool | null = null;

// 全局连接池；会话时区固定 +08:00，按北京时间计日
export function database(): Pool {
  if (pool) return pool;
  const e = env();
  const p = mysql.createPool({
    host: e.MYSQL_HOST, port: e.MYSQL_PORT, user: e.MYSQL_USER, password: e.MYSQL_PASSWORD,
    database: e.MYSQL_DATABASE, connectionLimit: 5, charset: "utf8mb4", timezone: "+08:00",
    enableKeepAlive: true, decimalNumbers: true,
  });
  p.on("connection", (c) => c.query("SET time_zone = '+08:00'"));
  pool = p.promise();
  return pool;
}
```

`lib/server/time.ts`：
```ts
// 北京时间工具
export function today(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(now);
}
export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}
```

`lib/server/errors.ts`：
```ts
// 业务错误：带 HTTP 状态码与错误码，统一转 JSON 响应
export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, init);
}

export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) return json({ code: e.code, message: e.message }, { status: e.status });
  console.error("未处理异常", e);
  return json({ code: "INTERNAL" }, { status: 500 });
}
```

`tests/helpers/env.ts`：
```ts
import { loadEnvFile } from "node:process";
// 测试统一读取 .env.test（指向 toolbox_test 库）
loadEnvFile(".env.test");
```

`tests/helpers/db.ts`：
```ts
import { database } from "@/lib/server/db";

const TABLES = ["ai_calls", "ai_routes", "ai_providers", "login_attempts", "sessions", "users"];

// 清空业务表并恢复默认设置与应用登记
export async function resetDb(): Promise<void> {
  const db = database();
  for (const t of TABLES) await db.query(`DELETE FROM ${t}`);
  await db.query("UPDATE settings SET v = '100000' WHERE k = 'default_daily_tokens'");
  await db.query("UPDATE settings SET v = '20' WHERE k = 'global_daily_cost_cap'");
  await db.query("UPDATE apps SET secret_hash = NULL");
}
```

- [x] **Step 5：写迁移测试**

`tests/migrate.test.ts`：
```ts
import { describe, expect, it } from "vitest";
import { database } from "@/lib/server/db";

describe("数据库迁移", () => {
  it("一期全部表都已创建", async () => {
    const [rows] = await database().query<any[]>("SHOW TABLES");
    const names = rows.map((r) => Object.values(r)[0]);
    for (const t of ["users", "sessions", "login_attempts", "apps", "ai_providers", "ai_routes", "ai_calls", "settings"]) {
      expect(names).toContain(t);
    }
  });

  it("默认设置与应用登记存在", async () => {
    const [s] = await database().query<any[]>("SELECT k, v FROM settings ORDER BY k");
    expect(s).toEqual([{ k: "default_daily_tokens", v: "100000" }, { k: "global_daily_cost_cap", v: "20" }]);
    const [a] = await database().query<any[]>("SELECT code, enabled FROM apps ORDER BY sort");
    expect(a).toEqual([{ code: "health", enabled: 1 }, { code: "fate", enabled: 0 }]);
  });
});
```

- [x] **Step 6：启动数据库、执行迁移并运行测试**

先打开 Docker Desktop（`open -a Docker`，等待其启动完成）。
```bash
pnpm install
pnpm db:up
pnpm migrate && pnpm migrate:test
pnpm test tests/migrate.test.ts
```
预期：两次迁移都输出 `已执行 001_init.sql`；测试 2 个用例 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 2：密码哈希与会话核心

**Files:**
- Create: `lib/server/auth/password.ts`、`lib/server/auth/session.ts`、`lib/server/users.ts`
- Test: `tests/session.test.ts`

**Interfaces:**
- Consumes: `database()`。
- Produces:
  - `hashPassword(pw: string): Promise<string>`、`verifyPassword(hash: string, pw: string): Promise<boolean>`
  - `type UserRow = { id: number; username: string; nickname: string; role: "admin" | "user"; status: "active" | "disabled"; daily_token_limit: number | null; created_at: Date }`
  - `createUser(input: { username: string; password: string; nickname: string; role?: "admin" | "user" }): Promise<UserRow>`、`findUserByUsername(username): Promise<(UserRow & { password_hash: string }) | null>`、`findUserById(id): Promise<UserRow | null>`
  - `SESSION_TTL_DAYS = 90`
  - `createSession(userId: number, meta: { userAgent?: string; ip?: string }, now?: Date): Promise<{ token: string; expiresAt: Date }>`
  - `verifySession(token: string, now?: Date): Promise<{ user: UserRow; renewed: boolean; expiresAt: Date } | null>`（过期、用户禁用返回 null；距上次续期超过 1 天时把到期时间延到 now+90 天并返回 `renewed: true`）
  - `revokeSession(token: string)`、`revokeAllSessions(userId: number, exceptToken?: string)`

- [x] **Step 1：写失败测试**

`tests/session.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { hashPassword, verifyPassword } from "@/lib/server/auth/password";
import { createSession, revokeAllSessions, revokeSession, verifySession } from "@/lib/server/auth/session";
import { database } from "@/lib/server/db";

const DAY = 86_400_000;

describe("密码", () => {
  it("哈希后可校验，错误密码校验失败", async () => {
    const h = await hashPassword("secret123");
    expect(h).not.toContain("secret123");
    expect(await verifyPassword(h, "secret123")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
  });
});

describe("会话", () => {
  beforeEach(resetDb);

  it("新会话可校验，数据库只存令牌哈希", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const [rows] = await database().query<any[]>("SELECT token_hash FROM sessions");
    expect(rows[0].token_hash).not.toBe(token);
    const v = await verifySession(token);
    expect(v?.user.username).toBe("zm");
    expect(v?.renewed).toBe(false);
  });

  it("超过 1 天未续期时续期到 90 天后", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const t0 = new Date("2026-11-01T10:00:00+08:00");
    const { token } = await createSession(u.id, {}, t0);
    const t1 = new Date(t0.getTime() + 2 * DAY);
    const v = await verifySession(token, t1);
    expect(v?.renewed).toBe(true);
    expect(v?.expiresAt.getTime()).toBe(t1.getTime() + 90 * DAY);
  });

  it("过期或用户禁用后校验失败", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const t0 = new Date("2026-11-01T10:00:00+08:00");
    const { token } = await createSession(u.id, {}, t0);
    expect(await verifySession(token, new Date(t0.getTime() + 91 * DAY))).toBeNull();
    const { token: t2 } = await createSession(u.id, {});
    await database().query("UPDATE users SET status = 'disabled' WHERE id = ?", [u.id]);
    expect(await verifySession(t2)).toBeNull();
  });

  it("退出当前与退出所有设备", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const a = await createSession(u.id, {});
    const b = await createSession(u.id, {});
    const c = await createSession(u.id, {});
    await revokeSession(a.token);
    expect(await verifySession(a.token)).toBeNull();
    await revokeAllSessions(u.id, b.token);
    expect(await verifySession(b.token)).not.toBeNull();
    expect(await verifySession(c.token)).toBeNull();
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/session.test.ts`
Expected: FAIL，提示找不到模块 `@/lib/server/users`。

- [x] **Step 3：实现**

`lib/server/auth/password.ts`：
```ts
import { hash, verify } from "@node-rs/argon2";

// argon2id 参数：内存 19 MiB、2 次迭代（OWASP 推荐下限，低配服务器可承受）
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashPassword(pw: string): Promise<string> {
  return hash(pw, OPTS);
}

export async function verifyPassword(stored: string, pw: string): Promise<boolean> {
  try {
    return await verify(stored, pw);
  } catch {
    return false;
  }
}
```

`lib/server/users.ts`：
```ts
import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import { hashPassword } from "./auth/password";

export type Role = "admin" | "user";
export type UserRow = {
  id: number; username: string; nickname: string; role: Role;
  status: "active" | "disabled"; daily_token_limit: number | null; created_at: Date;
};
const COLS = "id, username, nickname, role, status, daily_token_limit, created_at";

export async function createUser(input: { username: string; password: string; nickname: string; role?: Role }): Promise<UserRow> {
  const hash = await hashPassword(input.password);
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO users (username, password_hash, nickname, role) VALUES (?, ?, ?, ?)",
    [input.username, hash, input.nickname, input.role ?? "user"],
  );
  return (await findUserById(r.insertId))!;
}

export async function findUserById(id: number): Promise<UserRow | null> {
  const [rows] = await database().query<any[]>(`SELECT ${COLS} FROM users WHERE id = ?`, [id]);
  return rows[0] ?? null;
}

export async function findUserByUsername(username: string): Promise<(UserRow & { password_hash: string }) | null> {
  const [rows] = await database().query<any[]>(`SELECT ${COLS}, password_hash FROM users WHERE username = ?`, [username]);
  return rows[0] ?? null;
}
```

`lib/server/auth/session.ts`：
```ts
import crypto from "node:crypto";
import { database } from "../db";
import type { UserRow } from "../users";

export const SESSION_TTL_DAYS = 90;
const DAY = 86_400_000;
const RENEW_AFTER = DAY;

function sha256(s: string) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export async function createSession(userId: number, meta: { userAgent?: string; ip?: string }, now = new Date()) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * DAY);
  await database().query(
    "INSERT INTO sessions (user_id, token_hash, expires_at, last_renewed_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, sha256(token), expiresAt, now, meta.userAgent?.slice(0, 255) ?? null, meta.ip ?? null],
  );
  return { token, expiresAt };
}

// 校验会话；过期、用户禁用返回 null；超过 1 天未续期则顺带续期
export async function verifySession(token: string, now = new Date()): Promise<{ user: UserRow; renewed: boolean; expiresAt: Date } | null> {
  if (!token) return null;
  const [rows] = await database().query<any[]>(
    `SELECT s.id AS sid, s.expires_at, s.last_renewed_at,
            u.id, u.username, u.nickname, u.role, u.status, u.daily_token_limit, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    [sha256(token)],
  );
  const r = rows[0];
  if (!r || new Date(r.expires_at) <= now || r.status !== "active") return null;
  const user: UserRow = {
    id: r.id, username: r.username, nickname: r.nickname, role: r.role,
    status: r.status, daily_token_limit: r.daily_token_limit, created_at: r.created_at,
  };
  if (now.getTime() - new Date(r.last_renewed_at).getTime() > RENEW_AFTER) {
    const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * DAY);
    await database().query("UPDATE sessions SET expires_at = ?, last_renewed_at = ? WHERE id = ?", [expiresAt, now, r.sid]);
    return { user, renewed: true, expiresAt };
  }
  return { user, renewed: false, expiresAt: new Date(r.expires_at) };
}

export async function revokeSession(token: string) {
  await database().query("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
}

export async function revokeAllSessions(userId: number, exceptToken?: string) {
  if (exceptToken) {
    await database().query("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [userId, sha256(exceptToken)]);
  } else {
    await database().query("DELETE FROM sessions WHERE user_id = ?", [userId]);
  }
}
```

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/session.test.ts`
Expected: 5 个用例全部 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 3：登录限流与站内跳转校验

**Files:**
- Create: `lib/server/auth/rate-limit.ts`、`lib/server/auth/redirect.ts`
- Test: `tests/rate-limit.test.ts`、`tests/redirect.test.ts`

**Interfaces:**
- Produces:
  - `checkLoginAllowed(username: string, ip: string, now?: Date): Promise<{ allowed: true } | { allowed: false; retryAfterSec: number }>`
  - `recordLoginAttempt(username: string, ip: string, success: boolean, now?: Date): Promise<void>`
  - `safeRedirect(target: string | null | undefined): string`（只接受以 `/` 开头且不以 `//`、`/\` 开头的站内路径，否则返回 `/`）

- [x] **Step 1：写失败测试**

`tests/redirect.test.ts`：
```ts
import { describe, expect, it } from "vitest";
import { safeRedirect } from "@/lib/server/auth/redirect";

describe("站内跳转", () => {
  it.each([
    ["/health", "/health"],
    ["/health/ask?q=1", "/health/ask?q=1"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["https://evil.com", "/"],
    ["", "/"],
    [null, "/"],
  ])("%s → %s", (input, expected) => {
    expect(safeRedirect(input as string | null)).toBe(expected);
  });
});
```

`tests/rate-limit.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { checkLoginAllowed, recordLoginAttempt } from "@/lib/server/auth/rate-limit";

const t0 = new Date("2026-11-28T10:00:00+08:00");
const min = (n: number) => new Date(t0.getTime() + n * 60_000);

describe("登录限流", () => {
  beforeEach(resetDb);

  it("同一账号 15 分钟内失败 5 次后锁定，15 分钟后解锁", async () => {
    for (let i = 0; i < 5; i++) await recordLoginAttempt("zm", `10.0.0.${i}`, false, min(i));
    const r = await checkLoginAllowed("zm", "10.0.0.9", min(5));
    expect(r.allowed).toBe(false);
    expect(await checkLoginAllowed("zm", "10.0.0.9", min(20))).toEqual({ allowed: true });
  });

  it("同一 IP 15 分钟内失败 20 次后锁定", async () => {
    for (let i = 0; i < 20; i++) await recordLoginAttempt(`u${i}`, "1.2.3.4", false, min(0));
    expect((await checkLoginAllowed("other", "1.2.3.4", min(1))).allowed).toBe(false);
    expect((await checkLoginAllowed("other", "5.6.7.8", min(1))).allowed).toBe(true);
  });

  it("成功登录不计入失败次数", async () => {
    for (let i = 0; i < 6; i++) await recordLoginAttempt("zm", "1.1.1.1", true, min(i));
    expect((await checkLoginAllowed("zm", "1.1.1.1", min(7))).allowed).toBe(true);
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/redirect.test.ts tests/rate-limit.test.ts`
Expected: FAIL，找不到模块。

- [x] **Step 3：实现**

`lib/server/auth/redirect.ts`：
```ts
// 登录后跳转只允许站内路径，防开放重定向
export function safeRedirect(target: string | null | undefined): string {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) return "/";
  return target;
}
```

`lib/server/auth/rate-limit.ts`：
```ts
import { database } from "../db";

const WINDOW_MIN = 15;
const MAX_PER_USER = 5;
const MAX_PER_IP = 20;

// 统计窗口内的失败次数；超过阈值时返回剩余锁定秒数（以窗口内最早一次失败计）
async function failures(col: "username" | "ip", value: string, now: Date) {
  const since = new Date(now.getTime() - WINDOW_MIN * 60_000);
  const [rows] = await database().query<any[]>(
    `SELECT COUNT(*) AS n, MIN(created_at) AS first FROM login_attempts WHERE ${col} = ? AND success = 0 AND created_at > ? AND created_at <= ?`,
    [value, since, now],
  );
  return { n: Number(rows[0].n), first: rows[0].first ? new Date(rows[0].first) : null };
}

export async function checkLoginAllowed(username: string, ip: string, now = new Date()) {
  for (const [col, value, max] of [["username", username, MAX_PER_USER], ["ip", ip, MAX_PER_IP]] as const) {
    const f = await failures(col, value, now);
    if (f.n >= max && f.first) {
      const until = f.first.getTime() + WINDOW_MIN * 60_000;
      return { allowed: false as const, retryAfterSec: Math.max(1, Math.ceil((until - now.getTime()) / 1000)) };
    }
  }
  return { allowed: true as const };
}

export async function recordLoginAttempt(username: string, ip: string, success: boolean, now = new Date()) {
  await database().query("INSERT INTO login_attempts (username, ip, success, created_at) VALUES (?, ?, ?, ?)", [username, ip, success ? 1 : 0, now]);
}
```

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/redirect.test.ts tests/rate-limit.test.ts`
Expected: 全部 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 4：注册、登录、退出、续期接口

**Files:**
- Create: `lib/server/auth/cookies.ts`、`lib/server/auth/current.ts`、`app/api/auth/register/route.ts`、`app/api/auth/login/route.ts`、`app/api/auth/logout/route.ts`、`app/api/auth/logout-all/route.ts`、`app/api/auth/touch/route.ts`
- Test: `tests/auth-api.test.ts`

**Interfaces:**
- Consumes: 任务 2、3 的全部函数。
- Produces:
  - `COOKIE = "tb_session"`；`setSessionCookie(res: Response, token: string, expiresAt: Date): Response`；`clearSessionCookie(res: Response): Response`；`readToken(req: Request): string | null`
  - `clientIp(req: Request): string`（取 `x-forwarded-for` 第一段，否则 `x-real-ip`，否则 `"unknown"`）
  - `requireUser(req: Request): Promise<{ user: UserRow; token: string; renewed: boolean; expiresAt: Date }>`（无效抛 `HttpError(401, "UNAUTHORIZED")`）
  - `requireAdmin(req)`：同上，非管理员抛 `HttpError(403, "FORBIDDEN")`
  - `getPageUser(): Promise<UserRow | null>`：供服务端组件读取 Cookie（用 `next/headers` 的 `cookies()`）
  - 接口：`POST /api/auth/register {username,password,nickname}` → 201 `{user}` 并下发 Cookie；`POST /api/auth/login {username,password}` → 200 `{user}` 或 401 `INVALID_CREDENTIALS` / 429 `LOCKED`（`retryAfterSec`）；`POST /api/auth/logout`、`POST /api/auth/logout-all` → 204；`POST /api/auth/touch` → 204（续期时重新下发 Cookie）

- [x] **Step 1：写失败测试**

`tests/auth-api.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as touch } from "@/app/api/auth/touch/route";
import { verifySession } from "@/lib/server/auth/session";

function req(body: unknown, cookie?: string) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}
const tokenOf = (res: Response) => /tb_session=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";

describe("认证接口", () => {
  beforeEach(resetDb);

  it("注册即登录，默认普通用户，Cookie 为 HttpOnly 且 90 天", async () => {
    const res = await register(req({ username: "zm_01", password: "secret123", nickname: "张明" }));
    expect(res.status).toBe(201);
    expect((await res.json()).user.role).toBe("user");
    const sc = res.headers.get("set-cookie")!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/Max-Age=7776000/);
    expect(await verifySession(tokenOf(res))).not.toBeNull();
  });

  it("用户名格式不合法或密码太短返回 400，重复用户名返回 409", async () => {
    expect((await register(req({ username: "a", password: "secret123", nickname: "x" }))).status).toBe(400);
    expect((await register(req({ username: "zm", password: "short", nickname: "x" }))).status).toBe(400);
    await register(req({ username: "zm", password: "secret123", nickname: "x" }));
    expect((await register(req({ username: "zm", password: "secret123", nickname: "y" }))).status).toBe(409);
  });

  it("密码错误 401，连续 5 次后 429", async () => {
    await register(req({ username: "zm", password: "secret123", nickname: "x" }));
    for (let i = 0; i < 5; i++) expect((await login(req({ username: "zm", password: "bad" }))).status).toBe(401);
    const locked = await login(req({ username: "zm", password: "secret123" }));
    expect(locked.status).toBe(429);
    expect((await locked.json()).code).toBe("LOCKED");
  });

  it("登录成功后可退出", async () => {
    await register(req({ username: "zm", password: "secret123", nickname: "x" }));
    const res = await login(req({ username: "zm", password: "secret123" }));
    expect(res.status).toBe(200);
    const token = tokenOf(res);
    expect((await logout(req({}, `tb_session=${token}`))).status).toBe(204);
    expect(await verifySession(token)).toBeNull();
  });

  it("touch：未登录 401，已登录 204", async () => {
    expect((await touch(req({}))).status).toBe(401);
    const r = await register(req({ username: "zm", password: "secret123", nickname: "x" }));
    expect((await touch(req({}, `tb_session=${tokenOf(r)}`))).status).toBe(204);
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/auth-api.test.ts`
Expected: FAIL，找不到路由模块。

- [x] **Step 3：实现**

`lib/server/auth/cookies.ts`：
```ts
import { env } from "../env";

export const COOKIE = "tb_session";

export function readToken(req: Request): string | null {
  const m = /(?:^|;\s*)tb_session=([^;]+)/.exec(req.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): Response {
  const maxAge = Math.max(0, Math.round((expiresAt.getTime() - Date.now()) / 1000));
  const secure = env().COOKIE_SECURE === "true" ? "; Secure" : "";
  res.headers.append("set-cookie", `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
  return res;
}

export function clearSessionCookie(res: Response): Response {
  res.headers.append("set-cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
```

注意：测试断言 `Max-Age=7776000`（90 天）。`createSession` 与 `setSessionCookie` 之间有毫秒级误差，`Math.round` 后仍为 7776000。

`lib/server/auth/current.ts`：
```ts
import { cookies } from "next/headers";
import { HttpError } from "../errors";
import { readToken } from "./cookies";
import { verifySession } from "./session";
import type { UserRow } from "../users";

export async function requireUser(req: Request) {
  const token = readToken(req);
  const v = token ? await verifySession(token) : null;
  if (!v || !token) throw new HttpError(401, "UNAUTHORIZED");
  return { ...v, token };
}

export async function requireAdmin(req: Request) {
  const ctx = await requireUser(req);
  if (ctx.user.role !== "admin") throw new HttpError(403, "FORBIDDEN");
  return ctx;
}

// 服务端组件用：只读校验，不写 Cookie（续期由 /api/auth/touch 完成）
export async function getPageUser(): Promise<UserRow | null> {
  const token = (await cookies()).get("tb_session")?.value;
  if (!token) return null;
  return (await verifySession(token))?.user ?? null;
}
```

`app/api/auth/register/route.ts`：
```ts
import { z } from "zod";
import { createUser, findUserByUsername } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { clientIp, setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  username: z.string().regex(/^[A-Za-z0-9_]{3,20}$/),
  password: z.string().min(8).max(72),
  nickname: z.string().trim().min(1).max(32),
});

export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new HttpError(400, "INVALID_INPUT");
    if (await findUserByUsername(parsed.data.username)) throw new HttpError(409, "USERNAME_TAKEN");
    const user = await createUser(parsed.data);
    const s = await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? undefined, ip: clientIp(req) });
    return setSessionCookie(json({ user }, { status: 201 }), s.token, s.expiresAt);
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/auth/login/route.ts`：
```ts
import { z } from "zod";
import { findUserByUsername } from "@/lib/server/users";
import { verifyPassword } from "@/lib/server/auth/password";
import { createSession } from "@/lib/server/auth/session";
import { checkLoginAllowed, recordLoginAttempt } from "@/lib/server/auth/rate-limit";
import { clientIp, setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ username: z.string().min(1).max(20), password: z.string().min(1).max(72) });

export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new HttpError(400, "INVALID_INPUT");
    const { username, password } = parsed.data;
    const ip = clientIp(req);
    const allow = await checkLoginAllowed(username, ip);
    if (!allow.allowed) return json({ code: "LOCKED", retryAfterSec: allow.retryAfterSec }, { status: 429 });
    const user = await findUserByUsername(username);
    const ok = !!user && user.status === "active" && (await verifyPassword(user.password_hash, password));
    await recordLoginAttempt(username, ip, ok);
    if (!ok || !user) throw new HttpError(401, "INVALID_CREDENTIALS");
    const s = await createSession(user.id, { userAgent: req.headers.get("user-agent") ?? undefined, ip });
    const { password_hash: _, ...safe } = user;
    return setSessionCookie(json({ user: safe }), s.token, s.expiresAt);
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/auth/logout/route.ts`：
```ts
import { readToken, clearSessionCookie } from "@/lib/server/auth/cookies";
import { revokeSession } from "@/lib/server/auth/session";

export async function POST(req: Request) {
  const token = readToken(req);
  if (token) await revokeSession(token);
  return clearSessionCookie(new Response(null, { status: 204 }));
}
```

`app/api/auth/logout-all/route.ts`：
```ts
import { requireUser } from "@/lib/server/auth/current";
import { clearSessionCookie } from "@/lib/server/auth/cookies";
import { revokeAllSessions } from "@/lib/server/auth/session";
import { errorResponse } from "@/lib/server/errors";

export async function POST(req: Request) {
  try {
    const { user } = await requireUser(req);
    await revokeAllSessions(user.id);
    return clearSessionCookie(new Response(null, { status: 204 }));
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/auth/touch/route.ts`：
```ts
import { requireUser } from "@/lib/server/auth/current";
import { setSessionCookie } from "@/lib/server/auth/cookies";
import { errorResponse } from "@/lib/server/errors";

// 页面加载时调用一次：会话被续期就重新下发 Cookie，保持 90 天滑动有效期
export async function POST(req: Request) {
  try {
    const ctx = await requireUser(req);
    const res = new Response(null, { status: 204 });
    return ctx.renewed ? setSessionCookie(res, ctx.token, ctx.expiresAt) : res;
  } catch (e) {
    return errorResponse(e);
  }
}
```

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/auth-api.test.ts`
Expected: 5 个用例 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 5：个人中心接口与创建管理员脚本

**Files:**
- Create: `app/api/me/route.ts`、`app/api/me/password/route.ts`、`scripts/create-admin.ts`
- Modify: `lib/server/users.ts`（追加 `updateNickname`、`updatePassword`）
- Test: `tests/me-api.test.ts`

**Interfaces:**
- Produces:
  - `updateNickname(userId: number, nickname: string): Promise<void>`；`updatePassword(userId: number, newPassword: string): Promise<void>`
  - `GET /api/me` → `{ user, usage: { usedTokens: number; limit: number | null } }`（`limit` 为 null 表示不限，取值规则见任务 7 的 `userLimit`）
  - `PATCH /api/me {nickname}` → 200 `{user}`
  - `POST /api/me/password {oldPassword,newPassword}` → 204（旧密码错 400 `WRONG_PASSWORD`；成功后注销本人其他设备会话）

- [x] **Step 1：写失败测试**

`tests/me-api.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession, verifySession } from "@/lib/server/auth/session";
import { GET, PATCH } from "@/app/api/me/route";
import { POST as changePw } from "@/app/api/me/password/route";

const r = (method: string, token: string, body?: unknown) =>
  new Request("http://localhost/api/me", { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("个人中心接口", () => {
  beforeEach(resetDb);

  it("读取个人信息与当日用量", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const body = await (await GET(r("GET", token))).json();
    expect(body.user.nickname).toBe("张明");
    expect(body.usage).toEqual({ usedTokens: 0, limit: 100000 });
  });

  it("修改昵称", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const res = await PATCH(r("PATCH", token, { nickname: "明明" }));
    expect((await res.json()).user.nickname).toBe("明明");
  });

  it("改密码：旧密码错误 400；成功后其他设备失效", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const a = await createSession(u.id, {});
    const b = await createSession(u.id, {});
    expect((await changePw(r("POST", a.token, { oldPassword: "x", newPassword: "newpass123" }))).status).toBe(400);
    expect((await changePw(r("POST", a.token, { oldPassword: "secret123", newPassword: "newpass123" }))).status).toBe(204);
    expect(await verifySession(a.token)).not.toBeNull();
    expect(await verifySession(b.token)).toBeNull();
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/me-api.test.ts`
Expected: FAIL，找不到路由模块。

- [x] **Step 3：实现**

在 `lib/server/users.ts` 末尾追加：
```ts
export async function updateNickname(userId: number, nickname: string) {
  await database().query("UPDATE users SET nickname = ? WHERE id = ?", [nickname, userId]);
}

export async function updatePassword(userId: number, newPassword: string) {
  await database().query("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(newPassword), userId]);
}
```

`app/api/me/route.ts`（依赖任务 7 的 `usedTokensToday`、`userLimit`；本任务先实现任务 7 的 `lib/server/ai/quota.ts` 中这两个函数，任务 7 再补齐其余部分）：
```ts
import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { findUserById, updateNickname } from "@/lib/server/users";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    return json({ user, usage: { usedTokens: await usedTokensToday(user.id), limit: await userLimit(user) } });
  } catch (e) {
    return errorResponse(e);
  }
}

const Patch = z.object({ nickname: z.string().trim().min(1).max(32) });

export async function PATCH(req: Request) {
  try {
    const { user } = await requireUser(req);
    const p = Patch.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await updateNickname(user.id, p.data.nickname);
    return json({ user: await findUserById(user.id) });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/me/password/route.ts`：
```ts
import { z } from "zod";
import { requireUser } from "@/lib/server/auth/current";
import { findUserByUsername, updatePassword } from "@/lib/server/users";
import { verifyPassword } from "@/lib/server/auth/password";
import { revokeAllSessions } from "@/lib/server/auth/session";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(8).max(72) });

export async function POST(req: Request) {
  try {
    const { user, token } = await requireUser(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const full = await findUserByUsername(user.username);
    if (!full || !(await verifyPassword(full.password_hash, p.data.oldPassword))) throw new HttpError(400, "WRONG_PASSWORD");
    await updatePassword(user.id, p.data.newPassword);
    await revokeAllSessions(user.id, token);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`lib/server/ai/quota.ts`（本任务先写这两个函数）：
```ts
import { database } from "../db";
import type { UserRow } from "../users";

// 当日（北京时间）已用 Token
export async function usedTokensToday(userId: number): Promise<number> {
  const [rows] = await database().query<any[]>(
    "SELECT COALESCE(SUM(input_tokens + output_tokens), 0) AS n FROM ai_calls WHERE user_id = ? AND created_at >= CURDATE()",
    [userId],
  );
  return Number(rows[0].n);
}

// 用户每日上限：管理员不限（null）；单独设置优先，否则用全局默认
export async function userLimit(user: Pick<UserRow, "role" | "daily_token_limit">): Promise<number | null> {
  if (user.role === "admin") return null;
  if (user.daily_token_limit != null) return user.daily_token_limit;
  const [rows] = await database().query<any[]>("SELECT v FROM settings WHERE k = 'default_daily_tokens'");
  return Number(rows[0]?.v ?? 100000);
}
```

`scripts/create-admin.ts`：
```ts
// 用法：pnpm create-admin <用户名> <密码> <昵称>
import { createUser, findUserByUsername } from "../lib/server/users.ts";
import { database } from "../lib/server/db.ts";

const [username, password, nickname] = process.argv.slice(2);
if (!username || !password || !nickname) {
  console.error("用法：pnpm create-admin <用户名> <密码> <昵称>");
  process.exit(1);
}
if (await findUserByUsername(username)) {
  await database().query("UPDATE users SET role = 'admin' WHERE username = ?", [username]);
  console.log(`已把 ${username} 设为管理员`);
} else {
  await createUser({ username, password, nickname, role: "admin" });
  console.log(`已创建管理员 ${username}`);
}
await database().end();
```

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/me-api.test.ts`
Expected: 3 个用例 PASS。

- [x] **Step 5：创建本机管理员**

Run: `pnpm create-admin zhangming <自选密码> 张明`
Expected: 输出 `已创建管理员 zhangming`。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 6：密钥加密与 AI 供应商、路由、设置仓储

**Files:**
- Create: `lib/server/crypto/secret-box.ts`、`lib/server/ai/repo.ts`
- Test: `tests/secret-box.test.ts`、`tests/ai-repo.test.ts`

**Interfaces:**
- Produces:
  - `encrypt(plain: string): string`、`decrypt(box: string): string`（AES-256-GCM，格式 `v1:<iv hex>:<tag hex>:<密文 hex>`，主密钥 `TB_MASTER_KEY`）
  - `type Purpose = "text" | "vision" | "embedding" | "rerank" | "asr"`
  - `type ProviderView = { id: number; name: string; baseUrl: string; keyLast4: string; models: string[]; enabled: boolean }`
  - `listProviders(): Promise<ProviderView[]>`；`createProvider(input: { name; baseUrl; apiKey; models: string[] }): Promise<ProviderView>`；`updateProvider(id, patch: Partial<{ name; baseUrl; apiKey; models; enabled }>): Promise<void>`
  - `type RouteView = { purpose: Purpose; providerId: number; providerName: string; model: string; inputPrice: number; outputPrice: number }`
  - `listRoutes(): Promise<RouteView[]>`；`upsertRoute(r: { purpose; providerId; model; inputPrice; outputPrice }): Promise<void>`
  - `resolveRoute(purpose: Purpose): Promise<{ providerId: number; baseUrl: string; apiKey: string; model: string; inputPrice: number; outputPrice: number }>`（未配置或供应商停用抛 `HttpError(503, "ROUTE_NOT_CONFIGURED")`）
  - `getSetting(k: "default_daily_tokens" | "global_daily_cost_cap"): Promise<number>`；`setSetting(k, v: number): Promise<void>`

- [x] **Step 1：写失败测试**

`tests/secret-box.test.ts`：
```ts
import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/server/crypto/secret-box";

describe("密钥加密", () => {
  it("加密后可解密，密文不含明文且每次不同", () => {
    const a = encrypt("sk-abc123");
    const b = encrypt("sk-abc123");
    expect(a).not.toContain("sk-abc123");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("sk-abc123");
  });

  it("篡改密文解密失败", () => {
    const a = encrypt("sk-abc123");
    const parts = a.split(":");
    parts[3] = parts[3]!.replace(/.$/, (c) => (c === "0" ? "1" : "0"));
    expect(() => decrypt(parts.join(":"))).toThrow();
  });
});
```

`tests/ai-repo.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createProvider, getSetting, listProviders, listRoutes, resolveRoute, setSetting, updateProvider, upsertRoute } from "@/lib/server/ai/repo";

describe("AI 仓储", () => {
  beforeEach(resetDb);

  it("供应商列表只暴露 Key 末 4 位", async () => {
    await createProvider({ name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", apiKey: "sk-123456789abcd", models: ["deepseek-chat"] });
    const [p] = await listProviders();
    expect(p!.keyLast4).toBe("abcd");
    expect(JSON.stringify(p)).not.toContain("sk-123456789");
  });

  it("路由解析出解密后的 Key；供应商停用后报 503", async () => {
    const p = await createProvider({ name: "DS", baseUrl: "https://x/v1", apiKey: "sk-secret", models: ["m1"] });
    await upsertRoute({ purpose: "text", providerId: p.id, model: "m1", inputPrice: 1, outputPrice: 2 });
    const r = await resolveRoute("text");
    expect(r.apiKey).toBe("sk-secret");
    expect((await listRoutes())[0]!.providerName).toBe("DS");
    await updateProvider(p.id, { enabled: false });
    await expect(resolveRoute("text")).rejects.toMatchObject({ status: 503 });
    await expect(resolveRoute("vision")).rejects.toMatchObject({ code: "ROUTE_NOT_CONFIGURED" });
  });

  it("读写设置", async () => {
    expect(await getSetting("default_daily_tokens")).toBe(100000);
    await setSetting("global_daily_cost_cap", 35);
    expect(await getSetting("global_daily_cost_cap")).toBe(35);
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/secret-box.test.ts tests/ai-repo.test.ts`
Expected: FAIL，找不到模块。

- [x] **Step 3：实现**

`lib/server/crypto/secret-box.ts`：
```ts
import crypto from "node:crypto";
import { env } from "../env";

const key = () => Buffer.from(env().TB_MASTER_KEY, "hex");

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("hex"), c.getAuthTag().toString("hex"), enc.toString("hex")].join(":");
}

export function decrypt(box: string): string {
  const [v, iv, tag, data] = box.split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("密文格式错误");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "hex"));
  d.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([d.update(Buffer.from(data, "hex")), d.final()]).toString("utf8");
}
```

`lib/server/ai/repo.ts`：
```ts
import type { ResultSetHeader } from "mysql2";
import { database } from "../db";
import { decrypt, encrypt } from "../crypto/secret-box";
import { HttpError } from "../errors";

export type Purpose = "text" | "vision" | "embedding" | "rerank" | "asr";
export const PURPOSES: Purpose[] = ["vision", "text", "embedding", "rerank", "asr"];

export type ProviderView = { id: number; name: string; baseUrl: string; keyLast4: string; models: string[]; enabled: boolean };
const toView = (r: any): ProviderView => ({
  id: r.id, name: r.name, baseUrl: r.base_url, keyLast4: r.api_key_last4,
  models: typeof r.models === "string" ? JSON.parse(r.models) : r.models, enabled: !!r.enabled,
});

export async function listProviders(): Promise<ProviderView[]> {
  const [rows] = await database().query<any[]>("SELECT id, name, base_url, api_key_last4, models, enabled FROM ai_providers ORDER BY id");
  return rows.map(toView);
}

export async function createProvider(i: { name: string; baseUrl: string; apiKey: string; models: string[] }): Promise<ProviderView> {
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO ai_providers (name, base_url, api_key_enc, api_key_last4, models) VALUES (?, ?, ?, ?, ?)",
    [i.name, i.baseUrl.replace(/\/+$/, ""), encrypt(i.apiKey), i.apiKey.slice(-4), JSON.stringify(i.models)],
  );
  return (await listProviders()).find((p) => p.id === r.insertId)!;
}

export async function updateProvider(id: number, p: Partial<{ name: string; baseUrl: string; apiKey: string; models: string[]; enabled: boolean }>) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (p.name !== undefined) { sets.push("name = ?"); vals.push(p.name); }
  if (p.baseUrl !== undefined) { sets.push("base_url = ?"); vals.push(p.baseUrl.replace(/\/+$/, "")); }
  if (p.apiKey) { sets.push("api_key_enc = ?", "api_key_last4 = ?"); vals.push(encrypt(p.apiKey), p.apiKey.slice(-4)); }
  if (p.models !== undefined) { sets.push("models = ?"); vals.push(JSON.stringify(p.models)); }
  if (p.enabled !== undefined) { sets.push("enabled = ?"); vals.push(p.enabled ? 1 : 0); }
  if (!sets.length) return;
  await database().query(`UPDATE ai_providers SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
}

export type RouteView = { purpose: Purpose; providerId: number; providerName: string; model: string; inputPrice: number; outputPrice: number };

export async function listRoutes(): Promise<RouteView[]> {
  const [rows] = await database().query<any[]>(
    "SELECT r.purpose, r.provider_id, p.name, r.model, r.input_price, r.output_price FROM ai_routes r JOIN ai_providers p ON p.id = r.provider_id",
  );
  return rows.map((r) => ({ purpose: r.purpose, providerId: r.provider_id, providerName: r.name, model: r.model, inputPrice: Number(r.input_price), outputPrice: Number(r.output_price) }));
}

export async function upsertRoute(r: { purpose: Purpose; providerId: number; model: string; inputPrice: number; outputPrice: number }) {
  await database().query(
    `INSERT INTO ai_routes (purpose, provider_id, model, input_price, output_price) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE provider_id = VALUES(provider_id), model = VALUES(model), input_price = VALUES(input_price), output_price = VALUES(output_price)`,
    [r.purpose, r.providerId, r.model, r.inputPrice, r.outputPrice],
  );
}

export async function resolveRoute(purpose: Purpose) {
  const [rows] = await database().query<any[]>(
    `SELECT r.provider_id, p.base_url, p.api_key_enc, r.model, r.input_price, r.output_price
       FROM ai_routes r JOIN ai_providers p ON p.id = r.provider_id WHERE r.purpose = ? AND p.enabled = 1`,
    [purpose],
  );
  const r = rows[0];
  if (!r) throw new HttpError(503, "ROUTE_NOT_CONFIGURED");
  return { providerId: r.provider_id as number, baseUrl: r.base_url as string, apiKey: decrypt(r.api_key_enc), model: r.model as string, inputPrice: Number(r.input_price), outputPrice: Number(r.output_price) };
}

type SettingKey = "default_daily_tokens" | "global_daily_cost_cap";
export async function getSetting(k: SettingKey): Promise<number> {
  const [rows] = await database().query<any[]>("SELECT v FROM settings WHERE k = ?", [k]);
  return Number(rows[0]?.v);
}
export async function setSetting(k: SettingKey, v: number) {
  await database().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, String(v)]);
}
```

在 `.env.test` 中设置一个固定的 `TB_MASTER_KEY`（64 位十六进制，例如 64 个 `a`）。

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/secret-box.test.ts tests/ai-repo.test.ts`
Expected: 全部 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 7：额度、费用与调用账本

**Files:**
- Modify: `lib/server/ai/quota.ts`（追加 `assertQuota`、`costOf`、`costToday`）
- Create: `lib/server/ai/ledger.ts`
- Test: `tests/quota.test.ts`

**Interfaces:**
- Consumes: `usedTokensToday`、`userLimit`（任务 5）、`getSetting`（任务 6）。
- Produces:
  - `costOf(inputTokens: number, outputTokens: number, inputPrice: number, outputPrice: number): number`（单价为元/百万 Token，结果保留 6 位小数）
  - `costToday(): Promise<number>`（全站当日费用）
  - `assertQuota(user: Pick<UserRow, "id" | "role" | "daily_token_limit">): Promise<void>`：普通用户当日已用 ≥ 上限抛 `HttpError(429, "USER_QUOTA_EXCEEDED")`；全站当日费用 ≥ 上限且非管理员抛 `HttpError(429, "GLOBAL_BUDGET_EXCEEDED")`
  - `recordCall(c: { userId: number; appCode: string; purpose: Purpose; providerId: number | null; model: string; inputTokens: number; outputTokens: number; cost: number; durationMs: number; status: "ok" | "error" | "timeout" }): Promise<void>`
  - `callsSummary(date: string): Promise<{ count: number; tokens: number; cost: number }>`；`listCalls(date: string, limit = 100): Promise<Array<{ time: string; username: string; appCode: string; purpose: string; model: string; tokens: number; cost: number; status: string }>>`

- [x] **Step 1：写失败测试**

`tests/quota.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { assertQuota, costOf, costToday } from "@/lib/server/ai/quota";
import { recordCall } from "@/lib/server/ai/ledger";
import { setSetting } from "@/lib/server/ai/repo";
import { database } from "@/lib/server/db";

const call = (userId: number, tokens: number, cost: number) =>
  recordCall({ userId, appCode: "health", purpose: "text", providerId: null, model: "m", inputTokens: tokens, outputTokens: 0, cost, durationMs: 10, status: "ok" });

describe("额度与费用", () => {
  beforeEach(resetDb);

  it("费用按元/百万 Token 计算", () => {
    expect(costOf(1_000_000, 500_000, 2, 8)).toBe(6);
    expect(costOf(1234, 0, 3, 9)).toBe(0.003702);
  });

  it("普通用户超过默认上限被拒绝，单独上限优先", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    await call(u.id, 100000, 0.1);
    await expect(assertQuota(u)).rejects.toMatchObject({ code: "USER_QUOTA_EXCEEDED" });
    await database().query("UPDATE users SET daily_token_limit = 200000 WHERE id = ?", [u.id]);
    await expect(assertQuota({ ...u, daily_token_limit: 200000 })).resolves.toBeUndefined();
  });

  it("全站费用到上限后拒绝普通用户、放行管理员", async () => {
    const u = await createUser({ username: "u1", password: "secret123", nickname: "u" });
    const a = await createUser({ username: "ad", password: "secret123", nickname: "a", role: "admin" });
    await setSetting("global_daily_cost_cap", 1);
    await call(a.id, 10, 1.2);
    expect(await costToday()).toBeCloseTo(1.2);
    await expect(assertQuota(u)).rejects.toMatchObject({ code: "GLOBAL_BUDGET_EXCEEDED" });
    await expect(assertQuota(a)).resolves.toBeUndefined();
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/quota.test.ts`
Expected: FAIL，`recordCall`、`assertQuota` 未定义。

- [x] **Step 3：实现**

在 `lib/server/ai/quota.ts` 追加：
```ts
import { HttpError } from "../errors";
import { getSetting } from "./repo";

export function costOf(inTok: number, outTok: number, inPrice: number, outPrice: number): number {
  return Math.round(((inTok * inPrice + outTok * outPrice) / 1_000_000) * 1e6) / 1e6;
}

export async function costToday(): Promise<number> {
  const [rows] = await database().query<any[]>("SELECT COALESCE(SUM(cost), 0) AS c FROM ai_calls WHERE created_at >= CURDATE()");
  return Number(rows[0].c);
}

// 调用前检查：当日已用 < 上限才放行（单次可能略超，下一次即被拒）
export async function assertQuota(user: Pick<UserRow, "id" | "role" | "daily_token_limit">): Promise<void> {
  if (user.role === "admin") return;
  const limit = await userLimit(user);
  if (limit != null && (await usedTokensToday(user.id)) >= limit) throw new HttpError(429, "USER_QUOTA_EXCEEDED");
  if ((await costToday()) >= (await getSetting("global_daily_cost_cap"))) throw new HttpError(429, "GLOBAL_BUDGET_EXCEEDED");
}
```
（把文件顶部 import 合并：`import { database } from "../db"; import type { UserRow } from "../users"; import { HttpError } from "../errors"; import { getSetting } from "./repo";`）

`lib/server/ai/ledger.ts`：
```ts
import { database } from "../db";
import type { Purpose } from "./repo";

export async function recordCall(c: {
  userId: number; appCode: string; purpose: Purpose; providerId: number | null; model: string;
  inputTokens: number; outputTokens: number; cost: number; durationMs: number; status: "ok" | "error" | "timeout";
}) {
  await database().query(
    `INSERT INTO ai_calls (user_id, app_code, purpose, provider_id, model, input_tokens, output_tokens, cost, duration_ms, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.userId, c.appCode, c.purpose, c.providerId, c.model, c.inputTokens, c.outputTokens, c.cost, c.durationMs, c.status],
  );
}

export async function callsSummary(date: string) {
  const [rows] = await database().query<any[]>(
    "SELECT COUNT(*) AS n, COALESCE(SUM(input_tokens + output_tokens), 0) AS t, COALESCE(SUM(cost), 0) AS c FROM ai_calls WHERE DATE(created_at) = ?",
    [date],
  );
  return { count: Number(rows[0].n), tokens: Number(rows[0].t), cost: Number(rows[0].c) };
}

export async function listCalls(date: string, limit = 100) {
  const [rows] = await database().query<any[]>(
    `SELECT DATE_FORMAT(c.created_at, '%H:%i:%s') AS time, u.nickname AS username, c.app_code, c.purpose, c.model,
            c.input_tokens + c.output_tokens AS tokens, c.cost, c.status
       FROM ai_calls c JOIN users u ON u.id = c.user_id WHERE DATE(c.created_at) = ? ORDER BY c.id DESC LIMIT ?`,
    [date, limit],
  );
  return rows.map((r) => ({ time: r.time, username: r.username, appCode: r.app_code, purpose: r.purpose, model: r.model, tokens: Number(r.tokens), cost: Number(r.cost), status: r.status }));
}
```

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/quota.test.ts tests/me-api.test.ts`
Expected: 全部 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 8：OpenAI 兼容上游客户端

**Files:**
- Create: `lib/server/ai/upstream.ts`、`tests/helpers/fake-upstream.ts`
- Test: `tests/upstream.test.ts`

**Interfaces:**
- Produces（全部 60 秒超时，超时抛 `HttpError(504, "UPSTREAM_TIMEOUT")`，非 2xx 抛 `HttpError(502, "UPSTREAM_ERROR")`）：
  - `type Target = { baseUrl: string; apiKey: string; model: string }`
  - `chatCompletion(t: Target, body: ChatBody): Promise<{ json: any; inputTokens: number; outputTokens: number }>`，其中 `type ChatBody = { messages: unknown[]; tools?: unknown[]; tool_choice?: unknown; response_format?: unknown; max_tokens?: number; temperature?: number }`
  - `chatStream(t: Target, body: ChatBody): Promise<{ stream: ReadableStream<Uint8Array>; usage: Promise<{ inputTokens: number; outputTokens: number }> }>`：原样转发上游 SSE，同时从 `stream_options.include_usage` 的最后一块里解析用量
  - `embeddings(t: Target, inputs: Array<{ text: string } | { image: string }>): Promise<{ vectors: number[][]; inputTokens: number }>`（请求体按 Jina 多模态格式：`{ model, input: [{ text } | { image: <base64 或 data URL> }] }`，响应 `data[i].embedding`）
  - `rerank(t: Target, query: string, documents: string[], topN: number): Promise<{ results: Array<{ index: number; score: number }>; inputTokens: number }>`（`POST {base}/rerank`，响应 `results[i].relevance_score`）
  - `transcribe(t: Target, audio: Blob, filename: string): Promise<{ text: string }>`（`POST {base}/audio/transcriptions`，multipart：`file`、`model`）
- 测试工具：`startFakeUpstream(handlers: Record<string, (body: any, req: IncomingMessage) => { status?: number; json?: unknown; sse?: string[]; delayMs?: number }>): Promise<{ url: string; close(): Promise<void>; calls: Array<{ path: string; body: any; auth: string }> }>`

- [x] **Step 1：写假上游与失败测试**

`tests/helpers/fake-upstream.ts`：
```ts
import http, { type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

type Handler = (body: any, req: IncomingMessage) => { status?: number; json?: unknown; sse?: string[]; delayMs?: number };

// 本地假模型服务：按路径返回预设 JSON 或 SSE，用于测试网关与上游客户端
export async function startFakeUpstream(handlers: Record<string, Handler>) {
  const calls: Array<{ path: string; body: any; auth: string }> = [];
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString("utf8");
    let body: any = raw;
    try { body = JSON.parse(raw); } catch { /* multipart 等非 JSON 原样保留 */ }
    const path = (req.url ?? "").replace(/^\/v1/, "");
    calls.push({ path, body, auth: String(req.headers.authorization ?? "") });
    const h = handlers[path];
    if (!h) { res.statusCode = 404; res.end(); return; }
    const out = h(body, req);
    if (out.delayMs) await new Promise((r) => setTimeout(r, out.delayMs));
    res.statusCode = out.status ?? 200;
    if (out.sse) {
      res.setHeader("content-type", "text/event-stream");
      for (const line of out.sse) res.write(`data: ${line}\n\n`);
      res.end("data: [DONE]\n\n");
    } else {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(out.json ?? {}));
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/v1`, calls, close: () => new Promise<void>((r) => server.close(() => r())) };
}
```

`tests/upstream.test.ts`：
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { chatCompletion, chatStream, embeddings, rerank } from "@/lib/server/ai/upstream";

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; vi.useRealTimers(); });

describe("上游客户端", () => {
  it("chat：带 Bearer Key，返回用量", async () => {
    const f = await startFakeUpstream({ "/chat/completions": () => ({ json: { choices: [{ message: { content: "好" } }], usage: { prompt_tokens: 12, completion_tokens: 3 } } }) });
    close = f.close;
    const r = await chatCompletion({ baseUrl: f.url, apiKey: "sk-x", model: "m" }, { messages: [{ role: "user", content: "hi" }] });
    expect(r.json.choices[0].message.content).toBe("好");
    expect([r.inputTokens, r.outputTokens]).toEqual([12, 3]);
    expect(f.calls[0]!.auth).toBe("Bearer sk-x");
    expect(f.calls[0]!.body.model).toBe("m");
  });

  it("chat 上游 500 抛 UPSTREAM_ERROR", async () => {
    const f = await startFakeUpstream({ "/chat/completions": () => ({ status: 500, json: {} }) });
    close = f.close;
    await expect(chatCompletion({ baseUrl: f.url, apiKey: "k", model: "m" }, { messages: [] })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("流式：原样转发并解析末尾用量", async () => {
    const f = await startFakeUpstream({
      "/chat/completions": () => ({ sse: [
        JSON.stringify({ choices: [{ delta: { content: "你" } }] }),
        JSON.stringify({ choices: [{ delta: { content: "好" } }] }),
        JSON.stringify({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 2 } }),
      ] }),
    });
    close = f.close;
    const { stream, usage } = await chatStream({ baseUrl: f.url, apiKey: "k", model: "m" }, { messages: [] });
    const text = await new Response(stream).text();
    expect(text).toContain('"content":"你"');
    expect(await usage).toEqual({ inputTokens: 7, outputTokens: 2 });
    expect(f.calls[0]!.body.stream_options).toEqual({ include_usage: true });
  });

  it("向量与精排", async () => {
    const f = await startFakeUpstream({
      "/embeddings": (b) => ({ json: { data: b.input.map((_: unknown, i: number) => ({ embedding: [i, 1] })), usage: { total_tokens: 5 } } }),
      "/rerank": () => ({ json: { results: [{ index: 1, relevance_score: 0.9 }, { index: 0, relevance_score: 0.2 }], usage: { total_tokens: 8 } } }),
    });
    close = f.close;
    const e = await embeddings({ baseUrl: f.url, apiKey: "k", model: "clip" }, [{ text: "粥" }, { image: "data:image/jpeg;base64,AAA" }]);
    expect(e.vectors).toEqual([[0, 1], [1, 1]]);
    expect(f.calls[0]!.body.input[1]).toEqual({ image: "data:image/jpeg;base64,AAA" });
    const r = await rerank({ baseUrl: f.url, apiKey: "k", model: "rr" }, "q", ["a", "b"], 2);
    expect(r.results[0]).toEqual({ index: 1, score: 0.9 });
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/upstream.test.ts`
Expected: FAIL，找不到 `@/lib/server/ai/upstream`。

- [x] **Step 3：实现**

`lib/server/ai/upstream.ts`：
```ts
import { HttpError } from "../errors";

export type Target = { baseUrl: string; apiKey: string; model: string };
export type ChatBody = { messages: unknown[]; tools?: unknown[]; tool_choice?: unknown; response_format?: unknown; max_tokens?: number; temperature?: number };
const TIMEOUT_MS = 60_000;

async function post(t: Target, path: string, init: { json?: unknown; form?: FormData }): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${t.baseUrl}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${t.apiKey}`, ...(init.json ? { "content-type": "application/json" } : {}) },
      body: init.json ? JSON.stringify(init.json) : init.form,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.error("上游返回错误", path, res.status, (await res.text()).slice(0, 300));
      throw new HttpError(502, "UPSTREAM_ERROR");
    }
    return res;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if ((e as Error).name === "AbortError") throw new HttpError(504, "UPSTREAM_TIMEOUT");
    throw new HttpError(502, "UPSTREAM_ERROR");
  } finally {
    clearTimeout(timer);
  }
}

export async function chatCompletion(t: Target, body: ChatBody) {
  const json: any = await (await post(t, "/chat/completions", { json: { ...body, model: t.model } })).json();
  return { json, inputTokens: json.usage?.prompt_tokens ?? 0, outputTokens: json.usage?.completion_tokens ?? 0 };
}

// 流式：把上游 SSE 原样转给调用方，同时在旁路解析最后的 usage
export async function chatStream(t: Target, body: ChatBody) {
  const res = await post(t, "/chat/completions", { json: { ...body, model: t.model, stream: true, stream_options: { include_usage: true } } });
  let resolveUsage!: (u: { inputTokens: number; outputTokens: number }) => void;
  const usage = new Promise<{ inputTokens: number; outputTokens: number }>((r) => (resolveUsage = r));
  let buf = "";
  let found = { inputTokens: 0, outputTokens: 0 };
  const decoder = new TextDecoder();
  const tap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctrl) {
      ctrl.enqueue(chunk);
      buf += decoder.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const data = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (!data || data === "[DONE]") continue;
        try {
          const u = JSON.parse(data).usage;
          if (u) found = { inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0 };
        } catch { /* 非 JSON 行忽略 */ }
      }
    },
    flush() { resolveUsage(found); },
  });
  return { stream: res.body!.pipeThrough(tap), usage };
}

export async function embeddings(t: Target, inputs: Array<{ text: string } | { image: string }>) {
  const json: any = await (await post(t, "/embeddings", { json: { model: t.model, input: inputs } })).json();
  return { vectors: (json.data as Array<{ embedding: number[] }>).map((d) => d.embedding), inputTokens: json.usage?.total_tokens ?? 0 };
}

export async function rerank(t: Target, query: string, documents: string[], topN: number) {
  const json: any = await (await post(t, "/rerank", { json: { model: t.model, query, documents, top_n: topN } })).json();
  return {
    results: (json.results as Array<{ index: number; relevance_score: number }>).map((r) => ({ index: r.index, score: r.relevance_score })),
    inputTokens: json.usage?.total_tokens ?? 0,
  };
}

export async function transcribe(t: Target, audio: Blob, filename: string) {
  const form = new FormData();
  form.set("model", t.model);
  form.set("file", audio, filename);
  const json: any = await (await post(t, "/audio/transcriptions", { form })).json();
  return { text: String(json.text ?? "") };
}
```

- [x] **Step 4：运行确认通过**

Run: `pnpm test tests/upstream.test.ts`
Expected: 4 个用例 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 9：应用凭证、AI 网关编排与内部接口

**Files:**
- Create: `lib/server/apps.ts`、`lib/server/internal.ts`、`lib/server/ai/gateway.ts`、`app/api/internal/auth/verify/route.ts`、`app/api/internal/ai/chat/route.ts`、`app/api/internal/ai/embed/route.ts`、`app/api/internal/ai/rerank/route.ts`、`app/api/internal/ai/asr/route.ts`
- Test: `tests/internal-api.test.ts`

**Interfaces:**
- Consumes: 任务 2、6、7、8。
- Produces:
  - `listApps(opts?: { forRole?: Role }): Promise<AppView[]>`，`type AppView = { id: number; code: string; name: string; icon: string; entryUrl: string; widgetPath: string | null; description: string; sort: number; enabled: boolean; visibleRole: "all" | "admin"; hasSecret: boolean }`
  - `resetAppSecret(id: number): Promise<string>`（返回新凭证明文，库里只存 SHA-256）
  - `verifyAppCredential(code: string, secret: string): Promise<boolean>`
  - `requireApp(req: Request): Promise<string>`（校验 `X-App-Code`/`X-App-Secret`，失败抛 `HttpError(401, "APP_UNAUTHORIZED")`，返回 app code）
  - `gatewayChat(ctx: { user: UserRow; appCode: string; purpose: "text" | "vision" }, body: ChatBody): Promise<{ json: any; inputTokens: number; outputTokens: number }>`
  - `gatewayChatStream(ctx, body): Promise<ReadableStream<Uint8Array>>`（流结束后自动记账）
  - `gatewayEmbed(ctx: { user; appCode }, inputs): Promise<number[][]>`；`gatewayRerank(ctx, query, documents, topN)`；`gatewayAsr(ctx, audio: Blob, filename: string): Promise<string>`
  - 内部接口（全部需应用凭证）：
    - `POST /api/internal/auth/verify {sessionToken}` → 200 `{userId, username, nickname, role}` / 401
    - `POST /api/internal/ai/chat {userId, purpose, messages, tools?, tool_choice?, responseFormat?: "json"|"text", maxTokens?, stream?}` → 非流式 200 `{content, toolCalls, usage}`；流式返回 `text/event-stream`（上游 SSE 原样转发）；429 `{code: USER_QUOTA_EXCEEDED|GLOBAL_BUDGET_EXCEEDED}`；502/504
    - `POST /api/internal/ai/embed {userId, inputs}` → `{vectors}`
    - `POST /api/internal/ai/rerank {userId, query, documents, topN}` → `{results}`
    - `POST /api/internal/ai/asr`（multipart：`userId`、`file`）→ `{text}`

- [x] **Step 1：写失败测试**

`tests/internal-api.test.ts`：
```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { startFakeUpstream } from "./helpers/fake-upstream";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { createProvider, upsertRoute } from "@/lib/server/ai/repo";
import { resetAppSecret, listApps } from "@/lib/server/apps";
import { POST as verify } from "@/app/api/internal/auth/verify/route";
import { POST as chat } from "@/app/api/internal/ai/chat/route";
import { database } from "@/lib/server/db";

let fake: Awaited<ReturnType<typeof startFakeUpstream>>;
let secret = "";
const H = () => ({ "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret });
const post = (body: unknown, headers = H()) => new Request("http://localhost/x", { method: "POST", headers, body: JSON.stringify(body) });

beforeEach(async () => {
  await resetDb();
  fake = await startFakeUpstream({
    "/chat/completions": (b) => b.stream
      ? { sse: [JSON.stringify({ choices: [{ delta: { content: "好" } }] }), JSON.stringify({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 1 } })] }
      : { json: { choices: [{ message: { content: "{\"ok\":true}" } }], usage: { prompt_tokens: 100, completion_tokens: 20 } } },
  });
  const p = await createProvider({ name: "假模型", baseUrl: fake.url, apiKey: "sk-test", models: ["m"] });
  await upsertRoute({ purpose: "text", providerId: p.id, model: "m", inputPrice: 2, outputPrice: 8 });
  const health = (await listApps()).find((a) => a.code === "health")!;
  secret = await resetAppSecret(health.id);
});
afterEach(() => fake.close());

describe("内部接口", () => {
  it("凭证错误 401", async () => {
    const res = await verify(post({ sessionToken: "x" }, { ...H(), "x-app-secret": "bad" }));
    expect(res.status).toBe(401);
  });

  it("会话校验返回用户身份", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    const body = await (await verify(post({ sessionToken: token }))).json();
    expect(body).toEqual({ userId: u.id, username: "zm", nickname: "张明", role: "user" });
    expect((await verify(post({ sessionToken: "nope" }))).status).toBe(401);
  });

  it("非流式对话：返回内容并记账，Key 不出现在响应里", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [{ role: "user", content: "hi" }], responseFormat: "json" }));
    const body = await res.json();
    expect(body.content).toBe("{\"ok\":true}");
    expect(body.usage).toEqual({ inputTokens: 100, outputTokens: 20 });
    expect(JSON.stringify(body)).not.toContain("sk-test");
    expect(fake.calls[0]!.body.response_format).toEqual({ type: "json_object" });
    const [rows] = await database().query<any[]>("SELECT app_code, input_tokens, output_tokens, cost, status FROM ai_calls");
    expect(rows[0]).toMatchObject({ app_code: "health", input_tokens: 100, output_tokens: 20, status: "ok" });
    expect(Number(rows[0].cost)).toBeCloseTo(0.00036);
  });

  it("流式对话：转发 SSE，结束后记账", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [], stream: true }));
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(await res.text()).toContain('"content":"好"');
    await new Promise((r) => setTimeout(r, 50));
    const [rows] = await database().query<any[]>("SELECT input_tokens, output_tokens FROM ai_calls");
    expect(rows[0]).toMatchObject({ input_tokens: 4, output_tokens: 1 });
  });

  it("额度用完返回 429，且不调用上游", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    await database().query("UPDATE users SET daily_token_limit = 10 WHERE id = ?", [u.id]);
    await database().query("INSERT INTO ai_calls (user_id, app_code, purpose, model, input_tokens, status) VALUES (?, 'health', 'text', 'm', 10, 'ok')", [u.id]);
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [] }));
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("USER_QUOTA_EXCEEDED");
    expect(fake.calls.length).toBe(0);
  });

  it("上游失败记为 error 并返回 502", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    await fake.close();
    const res = await chat(post({ userId: u.id, purpose: "text", messages: [] }));
    expect(res.status).toBe(502);
    const [rows] = await database().query<any[]>("SELECT status FROM ai_calls");
    expect(rows[0].status).toBe("error");
    fake = await startFakeUpstream({});
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/internal-api.test.ts`
Expected: FAIL，找不到 `@/lib/server/apps`。

- [x] **Step 3：实现应用与凭证**

`lib/server/apps.ts`：
```ts
import crypto from "node:crypto";
import type { ResultSetHeader } from "mysql2";
import { database } from "./db";
import type { Role } from "./users";

export type AppView = {
  id: number; code: string; name: string; icon: string; entryUrl: string; widgetPath: string | null;
  description: string; sort: number; enabled: boolean; visibleRole: "all" | "admin"; hasSecret: boolean;
};
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const toView = (r: any): AppView => ({
  id: r.id, code: r.code, name: r.name, icon: r.icon, entryUrl: r.entry_url, widgetPath: r.widget_path,
  description: r.description, sort: r.sort, enabled: !!r.enabled, visibleRole: r.visible_role, hasSecret: !!r.secret_hash,
});

export async function listApps(opts: { forRole?: Role } = {}): Promise<AppView[]> {
  const [rows] = await database().query<any[]>("SELECT * FROM apps ORDER BY sort, id");
  const all = rows.map(toView);
  return opts.forRole ? all.filter((a) => a.visibleRole === "all" || opts.forRole === "admin") : all;
}

export async function createApp(i: { code: string; name: string; icon: string; entryUrl: string; widgetPath: string | null; description: string; sort: number }) {
  const [r] = await database().query<ResultSetHeader>(
    "INSERT INTO apps (code, name, icon, entry_url, widget_path, description, sort) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [i.code, i.name, i.icon, i.entryUrl, i.widgetPath, i.description, i.sort],
  );
  return r.insertId;
}

export async function updateApp(id: number, p: Partial<{ name: string; icon: string; entryUrl: string; widgetPath: string | null; description: string; sort: number; enabled: boolean; visibleRole: "all" | "admin" }>) {
  const map: Record<string, string> = { name: "name", icon: "icon", entryUrl: "entry_url", widgetPath: "widget_path", description: "description", sort: "sort", enabled: "enabled", visibleRole: "visible_role" };
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const [k, col] of Object.entries(map)) {
    const v = (p as Record<string, unknown>)[k];
    if (v !== undefined) { sets.push(`${col} = ?`); vals.push(typeof v === "boolean" ? (v ? 1 : 0) : v); }
  }
  if (sets.length) await database().query(`UPDATE apps SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
}

export async function resetAppSecret(id: number): Promise<string> {
  const secret = crypto.randomBytes(24).toString("base64url");
  await database().query("UPDATE apps SET secret_hash = ? WHERE id = ?", [sha(secret), id]);
  return secret;
}

export async function verifyAppCredential(code: string, secret: string): Promise<boolean> {
  const [rows] = await database().query<any[]>("SELECT secret_hash FROM apps WHERE code = ?", [code]);
  const h = rows[0]?.secret_hash;
  if (!h || !secret) return false;
  return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(sha(secret)));
}
```

`lib/server/internal.ts`：
```ts
import { verifyAppCredential } from "./apps";
import { HttpError } from "./errors";

export async function requireApp(req: Request): Promise<string> {
  const code = req.headers.get("x-app-code") ?? "";
  const secret = req.headers.get("x-app-secret") ?? "";
  if (!(await verifyAppCredential(code, secret))) throw new HttpError(401, "APP_UNAUTHORIZED");
  return code;
}
```

- [x] **Step 4：实现网关编排**

`lib/server/ai/gateway.ts`：
```ts
import type { UserRow } from "../users";
import { HttpError } from "../errors";
import { assertQuota, costOf } from "./quota";
import { recordCall } from "./ledger";
import { resolveRoute, type Purpose } from "./repo";
import { chatCompletion, chatStream, embeddings, rerank, transcribe, type ChatBody } from "./upstream";

type Ctx = { user: UserRow; appCode: string };

// 统一流程：额度检查 → 解析路由 → 调上游 → 记账（成功或失败都记）
async function run<T>(ctx: Ctx, purpose: Purpose, call: (t: Awaited<ReturnType<typeof resolveRoute>>) => Promise<T & { inputTokens: number; outputTokens: number }>) {
  await assertQuota(ctx.user);
  const route = await resolveRoute(purpose);
  const started = Date.now();
  try {
    const out = await call(route);
    await recordCall({
      userId: ctx.user.id, appCode: ctx.appCode, purpose, providerId: route.providerId, model: route.model,
      inputTokens: out.inputTokens, outputTokens: out.outputTokens,
      cost: costOf(out.inputTokens, out.outputTokens, route.inputPrice, route.outputPrice),
      durationMs: Date.now() - started, status: "ok",
    });
    return out;
  } catch (e) {
    await recordCall({
      userId: ctx.user.id, appCode: ctx.appCode, purpose, providerId: route.providerId, model: route.model,
      inputTokens: 0, outputTokens: 0, cost: 0, durationMs: Date.now() - started,
      status: e instanceof HttpError && e.code === "UPSTREAM_TIMEOUT" ? "timeout" : "error",
    });
    throw e;
  }
}

export function gatewayChat(ctx: Ctx & { purpose: "text" | "vision" }, body: ChatBody) {
  return run(ctx, ctx.purpose, (t) => chatCompletion(t, body));
}

export async function gatewayChatStream(ctx: Ctx & { purpose: "text" | "vision" }, body: ChatBody): Promise<ReadableStream<Uint8Array>> {
  await assertQuota(ctx.user);
  const route = await resolveRoute(ctx.purpose);
  const started = Date.now();
  const { stream, usage } = await chatStream(route, body).catch(async (e) => {
    await recordCall({ userId: ctx.user.id, appCode: ctx.appCode, purpose: ctx.purpose, providerId: route.providerId, model: route.model, inputTokens: 0, outputTokens: 0, cost: 0, durationMs: Date.now() - started, status: "error" });
    throw e;
  });
  usage.then((u) => recordCall({
    userId: ctx.user.id, appCode: ctx.appCode, purpose: ctx.purpose, providerId: route.providerId, model: route.model,
    inputTokens: u.inputTokens, outputTokens: u.outputTokens, cost: costOf(u.inputTokens, u.outputTokens, route.inputPrice, route.outputPrice),
    durationMs: Date.now() - started, status: "ok",
  })).catch((e) => console.error("流式记账失败", e));
  return stream;
}

export async function gatewayEmbed(ctx: Ctx, inputs: Array<{ text: string } | { image: string }>) {
  const out = await run(ctx, "embedding", async (t) => { const r = await embeddings(t, inputs); return { ...r, outputTokens: 0 }; });
  return out.vectors;
}

export async function gatewayRerank(ctx: Ctx, query: string, documents: string[], topN: number) {
  const out = await run(ctx, "rerank", async (t) => { const r = await rerank(t, query, documents, topN); return { ...r, outputTokens: 0 }; });
  return out.results;
}

export async function gatewayAsr(ctx: Ctx, audio: Blob, filename: string) {
  const out = await run(ctx, "asr", async (t) => ({ ...(await transcribe(t, audio, filename)), inputTokens: 0, outputTokens: 0 }));
  return out.text;
}
```

- [x] **Step 5：实现内部接口路由**

`app/api/internal/auth/verify/route.ts`：
```ts
import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { verifySession } from "@/lib/server/auth/session";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ sessionToken: z.string().min(1) });

export async function POST(req: Request) {
  try {
    await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const v = await verifySession(p.data.sessionToken);
    if (!v) throw new HttpError(401, "UNAUTHORIZED");
    const { id, username, nickname, role } = v.user;
    return json({ userId: id, username, nickname, role });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/internal/ai/chat/route.ts`：
```ts
import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayChat, gatewayChatStream } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  userId: z.number().int().positive(),
  purpose: z.enum(["text", "vision"]),
  messages: z.array(z.unknown()),
  tools: z.array(z.unknown()).optional(),
  tool_choice: z.unknown().optional(),
  responseFormat: z.enum(["json", "text"]).default("text"),
  maxTokens: z.number().int().positive().max(8000).optional(),
  stream: z.boolean().default(false),
});

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    const body = {
      messages: p.data.messages, tools: p.data.tools, tool_choice: p.data.tool_choice, max_tokens: p.data.maxTokens,
      ...(p.data.responseFormat === "json" ? { response_format: { type: "json_object" } } : {}),
    };
    const ctx = { user, appCode, purpose: p.data.purpose };
    if (p.data.stream) {
      const stream = await gatewayChatStream(ctx, body);
      return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" } });
    }
    const out = await gatewayChat(ctx, body);
    const msg = out.json.choices?.[0]?.message ?? {};
    return json({ content: msg.content ?? "", toolCalls: msg.tool_calls ?? [], usage: { inputTokens: out.inputTokens, outputTokens: out.outputTokens } });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/internal/ai/embed/route.ts`：
```ts
import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayEmbed } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  userId: z.number().int().positive(),
  inputs: z.array(z.union([z.object({ text: z.string().min(1) }), z.object({ image: z.string().min(1) })])).min(1).max(16),
});

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json({ vectors: await gatewayEmbed({ user, appCode }, p.data.inputs) });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/internal/ai/rerank/route.ts`：
```ts
import { z } from "zod";
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayRerank } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ userId: z.number().int().positive(), query: z.string().min(1), documents: z.array(z.string()).min(1).max(100), topN: z.number().int().positive().max(20).default(5) });

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(p.data.userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json({ results: await gatewayRerank({ user, appCode }, p.data.query, p.data.documents, p.data.topN) });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/internal/ai/asr/route.ts`：
```ts
import { requireApp } from "@/lib/server/internal";
import { findUserById } from "@/lib/server/users";
import { gatewayAsr } from "@/lib/server/ai/gateway";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const MAX_BYTES = 5 * 1024 * 1024; // 单段语音不超过 5MB

export async function POST(req: Request) {
  try {
    const appCode = await requireApp(req);
    const form = await req.formData();
    const userId = Number(form.get("userId"));
    const file = form.get("file");
    if (!userId || !(file instanceof Blob) || file.size === 0 || file.size > MAX_BYTES) throw new HttpError(400, "INVALID_INPUT");
    const user = await findUserById(userId);
    if (!user || user.status !== "active") throw new HttpError(403, "USER_DISABLED");
    return json({ text: await gatewayAsr({ user, appCode }, file, (file as File).name || "voice.webm") });
  } catch (e) {
    return errorResponse(e);
  }
}
```

- [x] **Step 6：运行确认通过**

Run: `pnpm test tests/internal-api.test.ts`
Expected: 6 个用例 PASS。

- [x] **检查点：** `pnpm test` 全部 PASS，`pnpm typecheck` 无错误。（不提交）

---

### 任务 10：管理后台接口

**Files:**
- Modify: `lib/server/users.ts`（追加 `listUsers`、`updateUserByAdmin`）
- Create: `app/api/admin/users/route.ts`、`app/api/admin/users/[id]/route.ts`、`app/api/admin/providers/route.ts`、`app/api/admin/providers/[id]/route.ts`、`app/api/admin/routes/route.ts`、`app/api/admin/settings/route.ts`、`app/api/admin/calls/route.ts`、`app/api/admin/apps/route.ts`、`app/api/admin/apps/[id]/route.ts`、`app/api/admin/apps/[id]/secret/route.ts`
- Test: `tests/admin-api.test.ts`

**Interfaces:**
- Produces（全部要求管理员，否则 401/403）：
  - `listUsers(q?: string): Promise<Array<UserRow & { usedTokens: number; limit: number | null }>>`
  - `updateUserByAdmin(id, p: Partial<{ role: Role; status: "active" | "disabled"; dailyTokenLimit: number | null }>)`：禁用时同时 `revokeAllSessions(id)`
  - `GET /api/admin/users?q=` → `{users}`；`PATCH /api/admin/users/:id {role?, status?, dailyTokenLimit?}` → 204（不允许管理员把自己降级或禁用：400 `CANNOT_CHANGE_SELF`）
  - `GET/POST /api/admin/providers`、`PATCH /api/admin/providers/:id`（POST 体：`{name, baseUrl, apiKey, models}`；PATCH 中 `apiKey` 为空串表示不改）
  - `GET /api/admin/routes` → `{routes}`；`PUT /api/admin/routes {purpose, providerId, model, inputPrice, outputPrice}` → 204
  - `GET /api/admin/settings` → `{defaultDailyTokens, globalDailyCostCap, costToday}`；`PUT /api/admin/settings {defaultDailyTokens, globalDailyCostCap}` → 204
  - `GET /api/admin/calls?date=YYYY-MM-DD` → `{summary, calls}`
  - `GET/POST /api/admin/apps`、`PATCH /api/admin/apps/:id`、`POST /api/admin/apps/:id/secret` → `{secret}`（只返回这一次）

- [x] **Step 1：写失败测试**

`tests/admin-api.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession, verifySession } from "@/lib/server/auth/session";
import { GET as listUsersApi } from "@/app/api/admin/users/route";
import { PATCH as patchUser } from "@/app/api/admin/users/[id]/route";
import { GET as listProvidersApi, POST as createProviderApi } from "@/app/api/admin/providers/route";
import { PUT as putSettings, GET as getSettings } from "@/app/api/admin/settings/route";
import { POST as resetSecret } from "@/app/api/admin/apps/[id]/secret/route";
import { listApps, verifyAppCredential } from "@/lib/server/apps";

const req = (token: string, method = "GET", body?: unknown, url = "http://localhost/api/admin") =>
  new Request(url, { method, headers: { cookie: `tb_session=${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function login(role: "admin" | "user", name = role) {
  const u = await createUser({ username: name, password: "secret123", nickname: name, role });
  return { user: u, token: (await createSession(u.id, {})).token };
}

describe("管理后台接口", () => {
  beforeEach(resetDb);

  it("普通用户访问返回 403", async () => {
    const { token } = await login("user");
    expect((await listUsersApi(req(token))).status).toBe(403);
  });

  it("列用户并带当日用量；禁用用户后其会话失效", async () => {
    const admin = await login("admin");
    const u = await login("user", "linxiao");
    const body = await (await listUsersApi(req(admin.token))).json();
    expect(body.users.map((x: any) => x.username).sort()).toEqual(["admin", "linxiao"]);
    expect(body.users.find((x: any) => x.username === "linxiao").limit).toBe(100000);
    expect((await patchUser(req(admin.token, "PATCH", { status: "disabled" }), params(u.user.id))).status).toBe(204);
    expect(await verifySession(u.token)).toBeNull();
  });

  it("不能修改自己的角色", async () => {
    const admin = await login("admin");
    const res = await patchUser(req(admin.token, "PATCH", { role: "user" }), params(admin.user.id));
    expect(res.status).toBe(400);
  });

  it("新增供应商后列表只含 Key 末 4 位", async () => {
    const admin = await login("admin");
    await createProviderApi(req(admin.token, "POST", { name: "DS", baseUrl: "https://a/v1", apiKey: "sk-zzzz9876", models: ["m"] }));
    const body = await (await listProvidersApi(req(admin.token))).json();
    expect(body.providers[0].keyLast4).toBe("9876");
    expect(JSON.stringify(body)).not.toContain("sk-zzzz");
  });

  it("修改设置", async () => {
    const admin = await login("admin");
    expect((await putSettings(req(admin.token, "PUT", { defaultDailyTokens: 50000, globalDailyCostCap: 30 }))).status).toBe(204);
    expect(await (await getSettings(req(admin.token))).json()).toMatchObject({ defaultDailyTokens: 50000, globalDailyCostCap: 30 });
  });

  it("重置应用凭证只返回一次明文，可用于校验", async () => {
    const admin = await login("admin");
    const health = (await listApps()).find((a) => a.code === "health")!;
    const { secret } = await (await resetSecret(req(admin.token, "POST"), params(health.id))).json();
    expect(await verifyAppCredential("health", secret)).toBe(true);
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/admin-api.test.ts`
Expected: FAIL，找不到路由模块。

- [x] **Step 3：实现用户管理函数**

在 `lib/server/users.ts` 追加：
```ts
import { revokeAllSessions } from "./auth/session";
import { usedTokensToday, userLimit } from "./ai/quota";

export async function listUsers(q?: string) {
  const like = `%${q ?? ""}%`;
  const [rows] = await database().query<any[]>(`SELECT ${COLS} FROM users WHERE username LIKE ? OR nickname LIKE ? ORDER BY id`, [like, like]);
  return Promise.all((rows as UserRow[]).map(async (u) => ({ ...u, usedTokens: await usedTokensToday(u.id), limit: await userLimit(u) })));
}

export async function updateUserByAdmin(id: number, p: Partial<{ role: Role; status: "active" | "disabled"; dailyTokenLimit: number | null }>) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (p.role) { sets.push("role = ?"); vals.push(p.role); }
  if (p.status) { sets.push("status = ?"); vals.push(p.status); }
  if (p.dailyTokenLimit !== undefined) { sets.push("daily_token_limit = ?"); vals.push(p.dailyTokenLimit); }
  if (sets.length) await database().query(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
  if (p.status === "disabled") await revokeAllSessions(id);
}
```

- [x] **Step 4：实现管理接口路由**

`app/api/admin/users/route.ts`：
```ts
import { requireAdmin } from "@/lib/server/auth/current";
import { listUsers } from "@/lib/server/users";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const q = new URL(req.url).searchParams.get("q") ?? undefined;
    return json({ users: await listUsers(q) });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/users/[id]/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { updateUserByAdmin } from "@/lib/server/users";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({
  role: z.enum(["admin", "user"]).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  dailyTokenLimit: z.number().int().nonnegative().nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireAdmin(req);
    const id = Number((await params).id);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success || !id) throw new HttpError(400, "INVALID_INPUT");
    if (id === user.id && (p.data.role || p.data.status)) throw new HttpError(400, "CANNOT_CHANGE_SELF");
    await updateUserByAdmin(id, p.data);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/providers/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { createProvider, listProviders } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ name: z.string().min(1).max(64), baseUrl: z.string().url(), apiKey: z.string().min(4), models: z.array(z.string().min(1)).min(1) });

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ providers: await listProviders() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    return json({ provider: await createProvider(p.data) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/providers/[id]/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { updateProvider } from "@/lib/server/ai/repo";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({
  name: z.string().min(1).max(64).optional(),
  baseUrl: z.string().url().optional(),
  apiKey: z.string().optional(),
  models: z.array(z.string().min(1)).min(1).optional(),
  enabled: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await updateProvider(Number((await params).id), { ...p.data, apiKey: p.data.apiKey || undefined });
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/routes/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { listRoutes, upsertRoute } from "@/lib/server/ai/repo";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  purpose: z.enum(["text", "vision", "embedding", "rerank", "asr"]),
  providerId: z.number().int().positive(),
  model: z.string().min(1),
  inputPrice: z.number().nonnegative(),
  outputPrice: z.number().nonnegative(),
});

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ routes: await listRoutes() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await upsertRoute(p.data);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/settings/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { getSetting, setSetting } from "@/lib/server/ai/repo";
import { costToday } from "@/lib/server/ai/quota";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({ defaultDailyTokens: z.number().int().positive(), globalDailyCostCap: z.number().positive() });

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ defaultDailyTokens: await getSetting("default_daily_tokens"), globalDailyCostCap: await getSetting("global_daily_cost_cap"), costToday: await costToday() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await setSetting("default_daily_tokens", p.data.defaultDailyTokens);
    await setSetting("global_daily_cost_cap", p.data.globalDailyCostCap);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/calls/route.ts`：
```ts
import { requireAdmin } from "@/lib/server/auth/current";
import { callsSummary, listCalls } from "@/lib/server/ai/ledger";
import { today } from "@/lib/server/time";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const date = new URL(req.url).searchParams.get("date") ?? today();
    return json({ summary: await callsSummary(date), calls: await listCalls(date) });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/apps/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { createApp, listApps } from "@/lib/server/apps";
import { errorResponse, HttpError, json } from "@/lib/server/errors";

const Body = z.object({
  code: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/), name: z.string().min(1).max(32), icon: z.string().min(1).max(32),
  entryUrl: z.string().min(1).max(255), widgetPath: z.string().max(255).nullable(), description: z.string().max(64).default(""), sort: z.number().int().default(0),
});

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    return json({ apps: await listApps() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    return json({ id: await createApp(p.data) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/apps/[id]/route.ts`：
```ts
import { z } from "zod";
import { requireAdmin } from "@/lib/server/auth/current";
import { updateApp } from "@/lib/server/apps";
import { errorResponse, HttpError } from "@/lib/server/errors";

const Body = z.object({
  name: z.string().min(1).max(32).optional(), icon: z.string().max(32).optional(), entryUrl: z.string().max(255).optional(),
  widgetPath: z.string().max(255).nullable().optional(), description: z.string().max(64).optional(), sort: z.number().int().optional(),
  enabled: z.boolean().optional(), visibleRole: z.enum(["all", "admin"]).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    const p = Body.safeParse(await req.json().catch(() => ({})));
    if (!p.success) throw new HttpError(400, "INVALID_INPUT");
    await updateApp(Number((await params).id), p.data);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
```

`app/api/admin/apps/[id]/secret/route.ts`：
```ts
import { requireAdmin } from "@/lib/server/auth/current";
import { resetAppSecret } from "@/lib/server/apps";
import { errorResponse, json } from "@/lib/server/errors";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req);
    return json({ secret: await resetAppSecret(Number((await params).id)) });
  } catch (e) {
    return errorResponse(e);
  }
}
```

- [x] **Step 5：运行确认通过**

Run: `pnpm test`
Expected: 全部测试 PASS。

- [x] **检查点：** `pnpm typecheck` 无错误。（不提交）

---

### 任务 11：界面外壳、PWA 与登录页

**Files:**
- Create: `app/ios.css`（复制 `prototype/v2/assets/ios.css`）、`app/layout.tsx`、`app/manifest.webmanifest/route.ts`、`public/icons/icon-192.png`、`public/icons/icon-512.png`、`public/icons/apple-touch-icon.png`、`public/illus/*.svg`（复制 `prototype/v2/assets/illus/`）、`components/Shell.tsx`、`components/Sheet.tsx`、`components/SessionKeeper.tsx`、`components/Icons.tsx`、`app/login/page.tsx`、`app/login/LoginForm.tsx`
- Test: 手动验收（见 Step 5）

**Interfaces:**
- Consumes: `getPageUser()`（任务 4）、`/api/auth/login|register|touch`。
- Produces:
  - `<Shell user active title eyebrow? actions? children />`：渲染 `.shell > .sidebar + .main`（侧栏：首页 `/`、个人中心 `/me`、管理后台 `/admin/users`（仅管理员））、`.navbar`、`.page-head`、手机 `.tabbar`（首页 / 我的 / 管理）
  - `<Sheet id open onClose title left? right? children />`：对应原型 `.sheet`，手机底部弹出、平板以上居中
  - `<SessionKeeper />`：客户端组件，挂载时 `fetch('/api/auth/touch', { method: 'POST' })` 一次；返回 401 时 `location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search)`
  - `Icon` 组件：`<Icon name="home" | "user" | "settings" | "plus" | "chev" | "search" | "heart" | "compass" />`（SVG 路径从原型对应位置复制）

- [x] **Step 1：复制样式与插画，生成图标**

```bash
cp ../toolbox/prototype/v2/assets/ios.css app/ios.css
mkdir -p public/illus public/icons && cp prototype/v2/assets/illus/*.svg public/illus/
```
图标：用品牌红 `#D0312D` 圆角方形底、白色线条百宝箱图形（与原型侧栏 logo 一致），导出 192、512 和 180（apple-touch-icon）三种 PNG。可用 `sips` 从一张 1024 SVG 转换：先用浏览器打开 `prototype/v2/login.html` 截取 logo 不合适时，直接手绘一张 1024×1024 SVG（红底白色四宫格线条）保存为 `public/icons/icon.svg`，再执行：
```bash
for s in 192 512 180; do rsvg-convert -w $s -h $s public/icons/icon.svg -o public/icons/icon-$s.png; done
mv public/icons/icon-180.png public/icons/apple-touch-icon.png
```
（没有 `rsvg-convert` 时先 `brew install librsvg`。）

- [x] **Step 2：写根布局与 PWA 清单**

`app/layout.tsx`：
```tsx
import "./ios.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "百宝箱",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "百宝箱", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F7F7F8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
```

`app/manifest.webmanifest/route.ts`：
```ts
// PWA 清单：作用域为整个域名，子应用（/health 等）都在同一个桌面应用窗口里
export function GET() {
  return Response.json({
    name: "百宝箱", short_name: "百宝箱", start_url: "/", scope: "/", display: "standalone",
    background_color: "#F7F7F8", theme_color: "#F7F7F8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  }, { headers: { "content-type": "application/manifest+json" } });
}
```

- [x] **Step 3：写通用组件**

`components/SessionKeeper.tsx`：
```tsx
"use client";
import { useEffect } from "react";

// 每次打开页面续一次会话；会话失效时带上当前路径去登录
export function SessionKeeper() {
  useEffect(() => {
    fetch("/api/auth/touch", { method: "POST" }).then((r) => {
      if (r.status === 401) location.href = `/login?redirect=${encodeURIComponent(location.pathname + location.search)}`;
    });
  }, []);
  return null;
}
```

`components/Sheet.tsx`：
```tsx
"use client";
import type { ReactNode } from "react";

// 底部面板（手机）/ 居中弹窗（平板以上），样式类见 ios.css 的 .sheet/.mask
export function Sheet(props: { open: boolean; onClose: () => void; title: string; left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className={`mask${props.open ? " show" : ""}`} onClick={props.onClose} />
      <div className={`sheet${props.open ? " show" : ""}`} role="dialog" aria-label={props.title}>
        <div className="grabber" />
        <div className="sh-head">
          {props.left ?? <button className="text-btn" onClick={props.onClose}>取消</button>}
          <h3>{props.title}</h3>
          {props.right ?? <span />}
        </div>
        {props.children}
      </div>
    </>
  );
}
```

`components/Icons.tsx`：每个图标是一个返回 `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">…</svg>` 的分支；路径从 `prototype/v2/index.html`、`prototype/v2/me.html` 的侧栏与标签栏 SVG 原样复制（`home`、`user`、`settings`、`search`、`chev`、`plus`），`heart` 与 `compass` 从 `prototype/v2/index.html` 的应用图标复制。
```tsx
type Name = "home" | "user" | "settings" | "plus" | "chev" | "search" | "heart" | "compass";
const PATHS: Record<Name, React.ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V20h-5v-5h-6v5H4z" />,
  user: <><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c1.4-3.6 4.2-5.5 7.5-5.5s6.1 1.9 7.5 5.5" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  chev: <path d="M9 6l6 6-6 6" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  heart: <path d="M12 20.5s-7.2-4.4-9.2-8.8C1.3 8.4 3.3 4.8 6.9 4.8c2 0 3.4 1 5.1 2.9 1.7-1.9 3.1-2.9 5.1-2.9 3.6 0 5.6 3.6 4.1 6.9-2 4.4-9.2 8.8-9.2 8.8z" />,
  compass: <><circle cx="12" cy="12" r="8.5" /><path d="M15 9l-2 4-4 2 2-4z" /></>,
};
export function Icon({ name, size = 20 }: { name: Name; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
```

`components/Shell.tsx`：
```tsx
import Link from "next/link";
import type { ReactNode } from "react";
import type { UserRow } from "@/lib/server/users";
import { Icon } from "./Icons";
import { SessionKeeper } from "./SessionKeeper";

type Active = "home" | "me" | "admin";

// 百宝箱页面外壳：侧栏（平板/电脑）+ 导航栏 + 页头 + 手机标签栏；结构与 prototype/v2/index.html 一致
export function Shell(props: { user: UserRow; active: Active; title: string; eyebrow?: string; actions?: ReactNode; withRail?: boolean; children: ReactNode }) {
  const isAdmin = props.user.role === "admin";
  const items: Array<{ key: Active; href: string; label: string; icon: "home" | "user" | "settings" }> = [
    { key: "home", href: "/", label: "首页", icon: "home" },
    { key: "me", href: "/me", label: "个人中心", icon: "user" },
    ...(isAdmin ? [{ key: "admin" as const, href: "/admin/users", label: "管理后台", icon: "settings" as const }] : []),
  ];
  return (
    <div className="shell app-toolbox">
      <SessionKeeper />
      <aside className="sidebar">
        <div className="sb-brand"><span className="sb-logo"><img src="/icons/icon.svg" alt="" width={18} height={18} /></span><span className="sb-text">百宝箱</span></div>
        {items.map((i) => (
          <Link key={i.key} className={`sb-item${props.active === i.key ? " on" : ""}`} href={i.href}><Icon name={i.icon} /><span className="sb-text">{i.label}</span></Link>
        ))}
      </aside>
      <main className={`main${props.withRail ? " with-rail" : ""}`}>
        <header className="navbar"><span className="nb-title">{props.title}</span></header>
        <div className="page-head">
          <div>{props.eyebrow && <div className="eyebrow">{props.eyebrow}</div>}<h1>{props.title}</h1></div>
          {props.actions && <div className="actions">{props.actions}</div>}
        </div>
        {props.children}
      </main>
      <nav className="tabbar">
        {items.map((i) => (
          <Link key={i.key} className={props.active === i.key ? "on" : ""} href={i.href}><Icon name={i.icon} size={25} />{i.key === "admin" ? "管理" : i.key === "me" ? "我的" : i.label}</Link>
        ))}
      </nav>
    </div>
  );
}
```
`ios.js` 中「滚动后导航栏毛玻璃」的逻辑改写为 `components/NavbarScroll.tsx` 客户端组件（`useEffect` 里监听 `scroll`，切换 `.navbar.scrolled`），在 `Shell` 中渲染一次。

- [x] **Step 4：写登录页**

`app/login/page.tsx`：
```tsx
import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { safeRedirect } from "@/lib/server/auth/redirect";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ redirect?: string }> }) {
  const target = safeRedirect((await searchParams).redirect);
  if (await getPageUser()) redirect(target);
  return <LoginForm redirectTo={target} />;
}
```
`app/login/LoginForm.tsx`：客户端组件。标记与样式从 `prototype/v2/login.html` 原样移植（电脑端左侧 `login.svg` 插画 + 右侧白卡片；手机端顶部小插画 + iOS 分组输入；「登录 / 注册」切换；注册多「昵称」）；删掉原型里的「演示：管理员 / 普通用户登录」链接。提交逻辑：
```tsx
async function submit(mode: "login" | "register", form: { username: string; password: string; nickname?: string }) {
  const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
  if (res.ok) { location.href = redirectTo; return null; }
  const { code, retryAfterSec } = await res.json();
  const msg: Record<string, string> = {
    INVALID_CREDENTIALS: "用户名或密码不对",
    LOCKED: `尝试次数太多，${Math.ceil(retryAfterSec / 60)} 分钟后再试`,
    USERNAME_TAKEN: "这个用户名已被注册",
    INVALID_INPUT: "用户名为 3–20 位字母、数字或下划线，密码至少 8 位",
  };
  return msg[code] ?? "暂时无法登录";
}
```
返回的错误文字显示在主按钮上方（红色 13px）。

- [x] **Step 5：手动验收**

```bash
pnpm dev
```
在浏览器打开 `http://localhost:3000/login`：
1. 375px：顶部小插画 + 表单；1440px：左插画右卡片。均无横向滚动。
2. 注册新账号后跳到 `/`（首页此时 404 属正常，任务 12 实现）。
3. 错误密码连续 5 次后出现「尝试次数太多」。
4. 访问 `http://localhost:3000/manifest.webmanifest` 返回 JSON，`start_url` 为 `/`。

- [x] **检查点：** `pnpm test`、`pnpm typecheck` 通过。（不提交）

---

### 任务 12：首页

**Files:**
- Create: `app/page.tsx`、`app/HomeAsk.tsx`、`app/HealthWidget.tsx`、`app/api/home/route.ts`
- Test: `tests/home-api.test.ts`

**Interfaces:**
- Consumes: `getPageUser()`、`listApps({forRole})`、`usedTokensToday`、`userLimit`。
- Produces:
  - `GET /api/home` → `{ apps: AppView[]（已启用 + 可见）, usage: { usedTokens, limit, byPurpose: Array<{ purpose: string; tokens: number }> } }`
  - 首页卡片协议（子应用实现，任务 12 只消费）：`GET {widgetPath}` → `{ title: string; link: string; items: Array<{ label: string; value: number | string; unit?: string; target?: number }> }`

- [x] **Step 1：写失败测试**

`tests/home-api.test.ts`：
```ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "./helpers/db";
import { createUser } from "@/lib/server/users";
import { createSession } from "@/lib/server/auth/session";
import { GET } from "@/app/api/home/route";
import { database } from "@/lib/server/db";

describe("首页聚合接口", () => {
  beforeEach(resetDb);

  it("只返回已启用且可见的应用，并按用途汇总当日用量", async () => {
    const u = await createUser({ username: "zm", password: "secret123", nickname: "张明" });
    const { token } = await createSession(u.id, {});
    await database().query("INSERT INTO ai_calls (user_id, app_code, purpose, model, input_tokens, output_tokens, status) VALUES (?, 'health', 'vision', 'm', 100, 20, 'ok'), (?, 'health', 'text', 'm', 30, 0, 'ok')", [u.id, u.id]);
    const body = await (await GET(new Request("http://localhost/api/home", { headers: { cookie: `tb_session=${token}` } }))).json();
    expect(body.apps.map((a: any) => a.code)).toEqual(["health"]);
    expect(body.usage.usedTokens).toBe(150);
    expect(body.usage.byPurpose).toEqual(expect.arrayContaining([{ purpose: "vision", tokens: 120 }, { purpose: "text", tokens: 30 }]));
  });
});
```

- [x] **Step 2：运行确认失败**

Run: `pnpm test tests/home-api.test.ts`
Expected: FAIL。

- [x] **Step 3：实现接口**

`app/api/home/route.ts`：
```ts
import { requireUser } from "@/lib/server/auth/current";
import { listApps } from "@/lib/server/apps";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { database } from "@/lib/server/db";
import { errorResponse, json } from "@/lib/server/errors";

export async function GET(req: Request) {
  try {
    const { user } = await requireUser(req);
    const apps = (await listApps({ forRole: user.role })).filter((a) => a.enabled);
    const [rows] = await database().query<any[]>(
      "SELECT purpose, SUM(input_tokens + output_tokens) AS tokens FROM ai_calls WHERE user_id = ? AND created_at >= CURDATE() GROUP BY purpose",
      [user.id],
    );
    return json({
      apps,
      usage: { usedTokens: await usedTokensToday(user.id), limit: await userLimit(user), byPurpose: rows.map((r) => ({ purpose: r.purpose, tokens: Number(r.tokens) })) },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
```

注意：测试期望 `apps` 只含 `health`，因为迁移里 `fate` 为停用。首页界面需要同时展示「知命 · 即将接入」灰卡，所以页面组件另外调用 `listApps({forRole})` 取全部（含停用），停用的渲染为灰态。

- [x] **Step 4：实现页面**

`app/page.tsx`（服务端组件）：
```tsx
import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { listApps } from "@/lib/server/apps";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { Shell } from "@/components/Shell";
import { HomeAsk } from "./HomeAsk";
import { HealthWidget } from "./HealthWidget";

function greeting(h: number) {
  return h < 6 ? "夜深了" : h < 11 ? "早上好" : h < 13 ? "中午好" : h < 18 ? "下午好" : "晚上好";
}

export default async function HomePage() {
  const user = await getPageUser();
  if (!user) redirect("/login");
  const apps = await listApps({ forRole: user.role });
  const used = await usedTokensToday(user.id);
  const limit = await userLimit(user);
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "numeric", hour12: false }).format(now));
  const date = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "long", day: "numeric", weekday: "short" }).format(now);
  return (
    <Shell user={user} active="home" title={`${greeting(hour)}，${user.nickname}`} eyebrow={date} withRail>
      {/* 以下结构从 prototype/v2/index.html 的 .content 部分移植：hero 提问区、应用、今日摘要；右栏 AI 用量 */}
      <div className="wrap content">
        <div className="stack">
          <HomeAsk />
          <section>
            <div className="sec-h"><h2>应用</h2></div>
            <div className="entry-grid">
              {apps.map((a) => a.enabled ? (
                <a key={a.code} className="entry-card" href={a.entryUrl}><img src={`/illus/entry-${a.code === "health" ? "health" : "fate"}.svg`} alt="" /><b>{a.name}</b><span>{a.description}</span></a>
              ) : (
                <div key={a.code} className="entry-card is-coming"><img src="/illus/entry-fate.svg" alt="" /><b>{a.name}</b><span>即将接入</span></div>
              ))}
            </div>
          </section>
          {apps.some((a) => a.code === "health" && a.enabled && a.widgetPath) && <HealthWidget path={apps.find((a) => a.code === "health")!.widgetPath!} />}
        </div>
        <aside className="rail stack">
          <section>
            <div className="sec-h"><h2>今日 AI 用量</h2></div>
            <div className="group pad">
              <div className="num" style={{ fontSize: 28, fontWeight: 700 }}>{used.toLocaleString()}<small className="muted" style={{ fontSize: 14 }}> Token</small></div>
              {limit != null && <><div className="bar" style={{ marginTop: 10 }}><i style={{ width: `${Math.min(100, (used / limit) * 100)}%`, background: "var(--brand)" }} /></div><div className="muted" style={{ fontSize: 13, marginTop: 6 }}>上限 {limit.toLocaleString()}</div></>}
            </div>
          </section>
        </aside>
      </div>
    </Shell>
  );
}
```
页面专属样式（`.entry-grid`、`.hero` 等）从 `prototype/v2/index.html` 的 `<style>` 复制到 `app/home.css` 并在 `page.tsx` 顶部 `import "./home.css"`。

`app/HomeAsk.tsx`（客户端组件，标记移植自原型 hero 区）：
```tsx
"use client";
import { useState } from "react";

const HOT = ["我最近睡得怎么样", "按我现在的体重多久能到目标", "今天晚饭吃什么合适"];

// 首页提问框：提交后跳到健康小助手的问答页并直接提问
export function HomeAsk() {
  const [q, setQ] = useState("");
  const go = (text: string) => { if (text.trim()) location.href = `/health/ask?q=${encodeURIComponent(text.trim())}`; };
  return (
    <section className="hero">
      <div className="hero-text">
        <h2 className="brand-title">今天也照顾好自己</h2>
        <form className="ask-box" onSubmit={(e) => { e.preventDefault(); go(q); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="问问健康助手" autoComplete="off" />
          <button className="btn btn-fill" type="submit">立即提问</button>
        </form>
        <div className="hot-q"><span>常问</span>{HOT.map((h) => <button key={h} type="button" onClick={() => go(h)}>{h}</button>)}</div>
      </div>
      <img className="hero-illus" src="/illus/home-hero.svg" alt="" />
    </section>
  );
}
```

`app/HealthWidget.tsx`（客户端组件：浏览器同域请求子应用卡片接口，3 秒超时，失败只隐藏本卡片）：
```tsx
"use client";
import { useEffect, useState } from "react";

type Widget = { title: string; link: string; items: Array<{ label: string; value: number | string; unit?: string; target?: number }> };

export function HealthWidget({ path }: { path: string }) {
  const [w, setW] = useState<Widget | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    fetch(path, { signal: ctrl.signal, credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then(setW).catch(() => setW(null)).finally(() => clearTimeout(t));
    return () => ctrl.abort();
  }, [path]);
  if (!w) return null;
  return (
    <section>
      <div className="sec-h"><h2>今日摘要</h2><a className="link" href={w.link}>打开</a></div>
      <a className="group hc-card" href={w.link}>
        {w.items.map((i) => (
          <div key={i.label} className="hc-stat">
            <div className="muted" style={{ fontSize: 13 }}>{i.label}</div>
            <div className="num" style={{ fontSize: 22, fontWeight: 700 }}>{typeof i.value === "number" ? i.value.toLocaleString() : i.value}{i.unit && <small className="muted" style={{ fontSize: 13 }}> {i.unit}</small>}</div>
            {i.target != null && typeof i.value === "number" && <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${Math.min(100, (i.value / i.target) * 100)}%`, background: "var(--brand)" }} /></div>}
          </div>
        ))}
      </a>
    </section>
  );
}
```
`.hc-card`、`.hc-stat` 样式：`.hc-card{display:grid;grid-template-columns:repeat(2,1fr)}`、`@media(min-width:1024px){.hc-card{grid-template-columns:repeat(4,1fr)}}`、`.hc-stat{padding:14px 16px;border-right:.5px solid var(--sep)}`，写入 `app/home.css`。

- [x] **Step 5：运行测试并手动验收**

Run: `pnpm test tests/home-api.test.ts`
Expected: PASS。

`pnpm dev` 后登录，访问 `/`：375 / 768 / 1440 三个宽度检查：hero 提问框、常问胶囊（手机横向滑动）、「应用」两张卡（知命灰态）、电脑右栏 AI 用量；健康小助手未启动时「今日摘要」不显示且无报错。

- [x] **检查点：** `pnpm test`、`pnpm typecheck` 通过。（不提交）

---

### 任务 13：个人中心与管理后台页面

**Files:**
- Create: `app/me/page.tsx`、`app/me/MeClient.tsx`、`app/admin/layout.tsx`、`app/admin/AdminNav.tsx`、`app/admin/users/page.tsx`、`app/admin/users/UsersClient.tsx`、`app/admin/ai/page.tsx`、`app/admin/ai/AiClient.tsx`、`app/admin/apps/page.tsx`、`app/admin/apps/AppsClient.tsx`
- Test: 手动验收（接口已在任务 5、10 覆盖）

**Interfaces:**
- Consumes: `GET/PATCH /api/me`、`POST /api/me/password`、`POST /api/auth/logout`、`POST /api/auth/logout-all`、任务 10 全部管理接口。

- [x] **Step 1：个人中心**

`app/me/page.tsx`：服务端取 `getPageUser()`（未登录 `redirect('/login?redirect=/me')`），渲染 `<Shell active="me" title="个人中心">` + `<MeClient user={user} />`。
`MeClient` 标记移植自 `prototype/v2/me.html`：头像（昵称首字）+ 昵称 + `@用户名 · 管理员`；分组「修改昵称」（`Sheet` + `PATCH /api/me`）、「修改密码」（`Sheet`：原密码 / 新密码 / 确认新密码，前端校验两次一致且 ≥ 8 位，`POST /api/me/password`，400 `WRONG_PASSWORD` 显示「原密码不对」）、「今日 AI 用量」（`GET /api/me` 的 `usage`，`limit` 为 null 显示「不限」）；分组「退出当前设备」（`POST /api/auth/logout` 后跳 `/login`）、「退出所有设备」（红字，打开确认 `Sheet`，确认后 `POST /api/auth/logout-all` 跳 `/login`）。

- [x] **Step 2：管理后台布局与导航**

`app/admin/layout.tsx`：服务端校验 `getPageUser()`，非管理员 `redirect('/')`；渲染管理后台外壳：侧栏项「用户 `/admin/users`、AI 网关 `/admin/ai`、应用 `/admin/apps`、返回首页 `/`」（侧栏结构同 `Shell`，eyebrow 固定「管理后台」）；手机端在页头下方显示 `.seg` 分段控件切换三页（`AdminNav` 客户端组件用 `usePathname()` 高亮）。

- [x] **Step 3：用户管理页**

`UsersClient` 移植自 `prototype/v2/admin/users.html`：搜索框（输入 300ms 防抖后 `GET /api/admin/users?q=`）；电脑端表格列「用户、角色、状态、今日用量/上限、注册时间」，手机端分组列表行；点行打开 `Sheet`：角色 `.seg`、启用开关、每日 Token 上限输入（留空提交 `null`）、今日用量只读；保存 `PATCH /api/admin/users/:id`，返回 400 `CANNOT_CHANGE_SELF` 时在面板内显示「不能修改自己的角色或状态」。

- [x] **Step 4：AI 网关页**

`AiClient` 移植自 `prototype/v2/admin/ai.html`：
- 「额度与费用」：`GET /api/admin/settings`，显示今日已花 / 全站上限进度条；「默认每日 Token」「全站每日费用上限」两行点开 `Sheet` 编辑，`PUT /api/admin/settings`。
- 「用途路由」：五行，标题用中文（看图识别 / 文字 / 向量 / 精排 / 语音转文字），副标题「供应商 · 输入/输出单价 元/百万」，右侧模型名；点开 `Sheet`：供应商下拉（`GET /api/admin/providers`）、模型下拉（该供应商的 `models`）、输入单价、输出单价，保存 `PUT /api/admin/routes`。
- 「模型供应商」：列表显示名称、`••••{keyLast4}`、模型；「新增」与编辑共用 `Sheet`（名称、Base URL、API Key（编辑时留空表示不改）、模型（逗号分隔）、启用开关）。
- 「调用记录」：`GET /api/admin/calls`，今日汇总三格（次数、Token、费用）+ 记录表（手机端为列表行）。

- [x] **Step 5：应用页**

`AppsClient` 移植自 `prototype/v2/admin/apps.html`（已删掉「接入端点」区块）：应用列表；编辑 `Sheet`（名称、入口路径、卡片接口路径、排序、启用开关、可见范围 `.seg`）；「重置凭证」→ `POST /api/admin/apps/:id/secret` → 新 `Sheet` 显示凭证明文与「复制」按钮（`navigator.clipboard.writeText`，点后按钮文字变「已复制」），关闭后不再显示；「登记应用」新增。

- [x] **Step 6：手动验收**

`pnpm dev`，用管理员登录：
1. `/me` 修改昵称、修改密码、退出所有设备都生效。
2. `/admin/users` 搜索、改角色、禁用（被禁用用户刷新页面后跳登录）。
3. `/admin/ai` 新增一个供应商（可先填假的 Base URL）、配置五个用途路由、修改上限。
4. `/admin/apps` 重置健康小助手凭证，把凭证填入 health 项目 `.env` 的 `TOOLBOX_APP_SECRET`（健康小助手计划任务 1 使用）。
5. 三个宽度检查无横向滚动；普通用户访问 `/admin/users` 被重定向到首页。

- [x] **检查点：** `pnpm test`、`pnpm typecheck`、`pnpm build` 全部通过。（不提交）

---

### 任务 14：与健康小助手联调冒烟

**Files:**
- Create: `scripts/smoke.mjs`
- Test: 运行冒烟脚本

**Interfaces:**
- Consumes: 全部接口；健康小助手已按其计划完成任务 1（能在 3001 端口启动）。

- [x] **Step 1：写冒烟脚本**

`scripts/smoke.mjs`：
```js
// 端到端冒烟：注册 → 登录 → touch → 内部会话校验 →（可选）经网关调用文字模型
// 用法：TOOLBOX_APP_SECRET=xxx node scripts/smoke.mjs [--ai]
const base = process.env.TOOLBOX_URL ?? "http://localhost:3000";
const secret = process.env.TOOLBOX_APP_SECRET;
if (!secret) { console.error("缺少 TOOLBOX_APP_SECRET"); process.exit(1); }
const username = `smoke${Date.now() % 100000}`;
const r1 = await fetch(`${base}/api/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password: "smokepass1", nickname: "冒烟" }) });
if (r1.status !== 201) throw new Error(`注册失败 ${r1.status}`);
const token = /tb_session=([^;]+)/.exec(r1.headers.get("set-cookie"))[1];
const v = await fetch(`${base}/api/internal/auth/verify`, { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret }, body: JSON.stringify({ sessionToken: decodeURIComponent(token) }) });
const me = await v.json();
if (me.username !== username) throw new Error("会话校验失败");
console.log("会话校验通过", me);
if (process.argv.includes("--ai")) {
  const c = await fetch(`${base}/api/internal/ai/chat`, { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret }, body: JSON.stringify({ userId: me.userId, purpose: "text", messages: [{ role: "user", content: "用一句话说你好" }] }) });
  console.log("文字模型", c.status, await c.json());
}
const h = await fetch(`${base}/health`, { headers: { cookie: `tb_session=${token}` }, redirect: "manual" });
console.log("转发到健康小助手", h.status);
```

- [x] **Step 2：运行**

```bash
pnpm dev   # 终端 1
# 终端 2：先在健康小助手目录 pnpm dev（3001）
TOOLBOX_APP_SECRET=<任务 13 重置得到的凭证> node scripts/smoke.mjs
```
Expected：输出「会话校验通过」和用户信息；「转发到健康小助手」为 200（健康小助手已启动）或 502（未启动）。配置真实供应商后加 `--ai` 应返回 200 与模型回复。

- [x] **检查点：** `pnpm test`、`pnpm typecheck`、`pnpm build` 全部通过。（不提交）

---

## 自查记录

- 设计文档覆盖：账号与会话（任务 2–5）、应用接入协议（任务 9）、AI 网关五种用途 / 额度 / 费用上限 / 账本（任务 6–9）、应用中心与首页卡片（任务 9、12）、管理后台（任务 10、13）、PWA（任务 11）、自适应与视觉规范（任务 11–13 均以 `prototype/v2` 为准）、测试（每个后端任务均含测试，界面任务含三宽度验收）。
- 「最近使用」列表（原型首页右栏）一期不做：设计文档未列为功能，避免为它新增访问记录表。
- 类型一致性：`UserRow`、`Purpose`、`AppView`、`ChatBody` 在定义任务之后的引用名称一致；内部接口字段 `userId / purpose / messages / responseFormat / stream` 与健康小助手计划的 `toolbox-client.ts` 一致。
