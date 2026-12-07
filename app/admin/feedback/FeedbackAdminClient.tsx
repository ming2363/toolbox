"use client";
import { useCallback, useEffect, useState } from "react";

type Item = { id: number; userId: number; nickname: string; content: string; status: "open" | "done"; createdAt: string };
const fmt = (s: string) => new Date(s).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function FeedbackAdminClient() {
  const [filter, setFilter] = useState<"" | "open" | "done">("");
  const [items, setItems] = useState<Item[]>([]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/feedback${filter ? `?status=${filter}` : ""}`);
    if (r.ok) setItems((await r.json()).feedback ?? []);
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  async function toggle(it: Item) {
    await fetch(`/api/admin/feedback/${it.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: it.status === "open" ? "done" : "open" }) });
    await load();
  }

  return (
    <div className="stack">
      <div className="seg an-days">
        {([["", "全部"], ["open", "待处理"], ["done", "已处理"]] as const).map(([v, label]) => (
          <button key={v} type="button" className={filter === v ? "on" : ""} onClick={() => setFilter(v)}>{label}</button>
        ))}
      </div>
      <div className="af-items">
        {items.map((it) => (
          <article key={it.id} className="af-item">
            <div className="af-top">
              <b>{it.nickname}</b>
              <span className={`fb-state ${it.status}`}>{it.status === "done" ? "已处理" : "待处理"}</span>
              <time className="num">{fmt(it.createdAt)}</time>
              <button type="button" className="btn btn-gray btn-sm" onClick={() => toggle(it)}>{it.status === "open" ? "标记已处理" : "恢复待处理"}</button>
            </div>
            <p>{it.content}</p>
          </article>
        ))}
        {items.length === 0 && <div className="group empty-box">暂无留言</div>}
      </div>
    </div>
  );
}
