import { verifyAppCredential } from "./apps";
import { HttpError } from "./errors";

export async function requireApp(req: Request): Promise<string> {
  const code = req.headers.get("x-app-code") ?? "";
  const secret = req.headers.get("x-app-secret") ?? "";
  if (!(await verifyAppCredential(code, secret))) throw new HttpError(401, "APP_UNAUTHORIZED");
  return code;
}
