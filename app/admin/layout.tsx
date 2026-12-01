import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getPageUser } from "@/lib/server/auth/current";
import { SessionKeeper } from "@/components/SessionKeeper";
import { NavbarScroll } from "@/components/NavbarScroll";
import { Icon } from "@/components/Icons";
import { Sidebar } from "./Sidebar";
import "./admin.css";

// 管理后台外壳：侧栏结构与 Shell 一致，手机端由各页内的 AdminNav 切换
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getPageUser();
  if (!user) redirect("/login?redirect=/admin/users");
  if (user.role !== "admin") redirect("/");
  return (
    <div className="shell app-toolbox">
      <SessionKeeper />
      <NavbarScroll />
      <Sidebar />
      <main className="main">{children}</main>
      <nav className="tabbar">
        <Link href="/"><Icon name="home" size={25} />首页</Link>
        <Link href="/me"><Icon name="user" size={25} />我的</Link>
        <Link href="/admin/users" className="on"><Icon name="settings" size={25} />管理</Link>
      </nav>
    </div>
  );
}
