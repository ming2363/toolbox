"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icons";

const chevLeft = <svg viewBox="0 0 11 19" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M9.5 1.5l-8 8 8 8" /></svg>;

// 电脑端左侧栏：按当前路径高亮
export function Sidebar() {
  const path = usePathname();
  const on = (href: string) => (path === href || path.startsWith(`${href}/`) ? " sb-item on" : " sb-item");
  return (
    <aside className="sidebar">
      <div className="sb-brand"><span className="sb-logo"><img src="/icons/icon.svg" alt="" width={18} height={18} /></span><span className="sb-text">百宝箱</span></div>
      <Link className={on("/admin/users")} href="/admin/users"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19.5c1.2-3.1 3.6-4.8 6.5-4.8s5.3 1.7 6.5 4.8" strokeLinecap="round" /><circle cx="17" cy="9" r="2.5" /><path d="M18 15c1.8.5 3.2 1.8 4 4" strokeLinecap="round" /></svg><span className="sb-text">用户</span></Link>
      <Link className={on("/admin/ai")} href="/admin/ai"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="5" width="14" height="14" rx="3" /><path d="M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></svg><span className="sb-text">AI 网关</span></Link>
      <Link className={on("/admin/apps")} href="/admin/apps"><Icon name="settings" /><span className="sb-text">应用</span></Link>
      <Link className={on("/admin/analytics")} href="/admin/analytics"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V10M10 20V4M16 20v-8M21 20H3" /></svg><span className="sb-text">数据</span></Link>
      <Link className={on("/admin/feedback")} href="/admin/feedback"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-8 8H4l2.4-2.9A8 8 0 1 1 21 12z" /><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" /></svg><span className="sb-text">留言</span></Link>
      <Link className="sb-item sb-foot" href="/">{chevLeft}<span className="sb-text muted">返回首页</span></Link>
    </aside>
  );
}
