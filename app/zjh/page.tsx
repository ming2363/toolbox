import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { SessionKeeper } from "@/components/SessionKeeper";
import { ZjhApp } from "./ZjhApp";
import "./zjh.css";

export const metadata: Metadata = { title: "炸金花" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0D0807" };

// 牌桌是全屏的，不套通用外壳
export default async function ZjhPage() {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/zjh");
  return <><SessionKeeper /><ZjhApp /></>;
}
