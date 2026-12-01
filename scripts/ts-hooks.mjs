// Node 原生剥离 TypeScript 时，按 Next/tsc 的规则解析无扩展名与 @/ 别名导入（与 fate-ai 的 worker.mjs 一致）
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

registerHooks({
  resolve(specifier, context, next) {
    const candidate = specifier.startsWith("@/") ? pathToFileURL(resolve(specifier.slice(2))).href : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL).href : null;
    if (candidate?.startsWith("file:") && !candidate.includes("/node_modules/")) {
      if (existsSync(fileURLToPath(candidate))) return next(candidate, context);
      for (const suffix of [".ts", "/index.ts"]) if (existsSync(fileURLToPath(candidate + suffix))) return next(candidate + suffix, context);
    }
    return next(specifier, context);
  },
});
