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
