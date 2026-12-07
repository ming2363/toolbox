import "./ios.css";
import type { Metadata, Viewport } from "next";
import { Tracker } from "@/components/Tracker";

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
      <body><Tracker />{children}</body>
    </html>
  );
}
