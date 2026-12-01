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
