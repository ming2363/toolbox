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
