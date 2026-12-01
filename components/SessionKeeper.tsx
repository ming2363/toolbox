"use client";
import { useEffect } from "react";

// 每次打开页面续一次会话；会话失效时带上当前路径去登录
export function SessionKeeper() {
  useEffect(() => {
    fetch("/api/auth/touch", { method: "POST" }).then((r) => {
      if (r.status === 401) location.href = `/login?redirect=${encodeURIComponent(location.pathname + location.search)}`;
    });
  }, []);
  return null;
}
