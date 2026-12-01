import Link from "next/link";
import type { ReactNode } from "react";
import type { UserRow } from "@/lib/server/users";
import { Icon } from "./Icons";
import { SessionKeeper } from "./SessionKeeper";
import { NavbarScroll } from "./NavbarScroll";

type Active = "home" | "me" | "admin";
const chevLeft = <svg viewBox="0 0 11 19" width={11} height={19} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M9.5 1.5l-8 8 8 8" /></svg>;

// 百宝箱页面外壳：侧栏（平板/电脑）+ 导航栏 + 页头 + 手机标签栏；结构与 prototype/v2/index.html 一致
export function Shell(props: { user: UserRow; active: Active; title: string; eyebrow?: string; actions?: ReactNode; withRail?: boolean; back?: { href: string; label: string }; children: ReactNode }) {
  const isAdmin = props.user.role === "admin";
  const items: Array<{ key: Active; href: string; label: string; icon: "home" | "user" | "settings" }> = [
    { key: "home", href: "/", label: "首页", icon: "home" },
    { key: "me", href: "/me", label: "个人中心", icon: "user" },
    ...(isAdmin ? [{ key: "admin" as const, href: "/admin/users", label: "管理后台", icon: "settings" as const }] : []),
  ];
  return (
    <div className="shell app-toolbox">
      <SessionKeeper />
      <NavbarScroll />
      <aside className="sidebar">
        <div className="sb-brand"><span className="sb-logo"><img src="/icons/icon.svg" alt="" width={18} height={18} /></span><span className="sb-text">百宝箱</span></div>
        {items.map((i) => (
          <Link key={i.key} className={`sb-item${props.active === i.key ? " on" : ""}`} href={i.href}><Icon name={i.icon} /><span className="sb-text">{i.label}</span></Link>
        ))}
      </aside>
      <main className={`main${props.withRail ? " with-rail" : ""}`}>
        <header className="navbar">{props.back && <Link className="nb-back" href={props.back.href}>{chevLeft}{props.back.label}</Link>}<span className="nb-title">{props.title}</span></header>
        <div className="page-head">
          <div>{props.eyebrow && <div className="eyebrow">{props.eyebrow}</div>}<h1>{props.title}</h1></div>
          {props.actions && <div className="actions">{props.actions}</div>}
        </div>
        {props.children}
      </main>
      <nav className="tabbar">
        {items.map((i) => (
          <Link key={i.key} className={props.active === i.key ? "on" : ""} href={i.href}><Icon name={i.icon} size={25} />{i.key === "admin" ? "管理" : i.key === "me" ? "我的" : i.label}</Link>
        ))}
      </nav>
    </div>
  );
}
