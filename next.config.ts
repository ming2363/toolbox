import type { NextConfig } from "next";

const healthOrigin = process.env.HEALTH_DEV_ORIGIN; // 例如 http://localhost:3001
const fateOrigin = process.env.FATE_DEV_ORIGIN; // 例如 http://localhost:3002
const zjhOrigin = process.env.ZJH_DEV_ORIGIN; // 例如 http://localhost:3005

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // 开发时 /health 的反向代理会把 SSE 压缩后整段缓冲，关掉才能逐字看到；线上压缩由 Nginx 负责
  compress: false,
  serverExternalPackages: ["@node-rs/argon2"],
  async rewrites() {
    const rules = [];
    if (healthOrigin) rules.push({ source: "/health/:path*", destination: `${healthOrigin}/health/:path*` });
    if (fateOrigin) rules.push({ source: "/fate/:path*", destination: `${fateOrigin}/fate/:path*` });
    if (zjhOrigin) rules.push({ source: "/zjh/:path*", destination: `${zjhOrigin}/zjh/:path*` });
    return rules;
  },
};

export default nextConfig;
