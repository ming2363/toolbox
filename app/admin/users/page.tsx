import Link from "next/link";
import { getPageUser } from "@/lib/server/auth/current";
import { redirect } from "next/navigation";
import { AdminNav } from "../AdminNav";
import { UsersClient } from "./UsersClient";

const chevLeft = <svg viewBox="0 0 11 19" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M9.5 1.5l-8 8 8 8" /></svg>;

export default async function AdminUsersPage() {
  const me = await getPageUser();
  if (!me || me.role !== "admin") redirect(me ? "/" : "/login?redirect=/admin/users");
  return (
    <>
      <header className="navbar"><Link href="/" className="nb-back">{chevLeft}百宝箱</Link><span className="nb-title">用户</span></header>
      <div className="page-head"><div><div className="eyebrow">管理后台</div><h1>用户</h1></div></div>
      <div className="wrap"><AdminNav /><UsersClient meId={me.id} /></div>
    </>
  );
}
