"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [["/admin/users", "用户"], ["/admin/ai", "AI 网关"], ["/admin/apps", "应用"], ["/admin/analytics", "数据"], ["/admin/feedback", "留言"]] as const;

// 手机端管理后台内部切换（768px 以上隐藏）
export function AdminNav() {
  const path = usePathname();
  return (
    <div className="seg admin-subnav">
      {ITEMS.map(([href, label]) => <Link key={href} href={href} className={path.startsWith(href) ? "on" : ""}>{label}</Link>)}
    </div>
  );
}
