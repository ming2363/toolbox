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
  SEARXNG_URL: z.string().default(""),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
