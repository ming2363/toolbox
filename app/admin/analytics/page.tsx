import Link from "next/link";
import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { AdminNav } from "../AdminNav";
import { AnalyticsClient } from "./AnalyticsClient";

const chevLeft = <svg viewBox="0 0 11 19" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M9.5 1.5l-8 8 8 8" /></svg>;

export default async function AdminAnalyticsPage() {
  const me = await getPageUser();
  if (!me || me.role !== "admin") redirect(me ? "/" : "/login?redirect=/admin/analytics");
  return (
    <>
      <header className="navbar"><Link href="/" className="nb-back">{chevLeft}百宝箱</Link><span className="nb-title">数据看板</span></header>
      <div className="page-head"><div><div className="eyebrow">管理后台</div><h1>数据看板</h1></div></div>
      <div className="wrap"><AdminNav /><AnalyticsClient /></div>
    </>
  );
}
