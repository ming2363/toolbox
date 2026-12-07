"use client";
import { useEffect, useState } from "react";

type Item = { id: number; userId: number; nickname: string; content: string; status: "open" | "done"; createdAt: string };

const fmt = (s: string) => new Date(s).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function FeedbackClient({ meId }: { meId: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/feedback").then((r) => r.json()).then((d) => setItems(d.feedback ?? [])).catch(() => {});
  }, []);

  async function submit() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true); setErr("");
    const r = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.message ?? "提交失败，请稍后再试"); return; }
    setItems((xs) => [d.item, ...xs]);
    setDraft("");
  }

  return (
    <div className="wrap fb-layout">
      <section className="fb-compose">
        <div className="sec-h"><h2>写下你的想法</h2></div>
        <div className="group fb-box">
          <textarea value={draft} maxLength={2000} rows={5} placeholder="想要什么新功能、哪里用着不顺、希望怎么改，都可以写在这里" onChange={(e) => setDraft(e.target.value)} />
          <div className="fb-foot">
            <span className="fb-count num">{draft.length}/2000</span>
            <button type="button" className="btn btn-fill btn-sm" disabled={!draft.trim() || busy} onClick={submit}>{busy ? "提交中…" : "发布留言"}</button>
          </div>
        </div>
        {err && <p className="fb-err">{err}</p>}
      </section>
      <section className="fb-list">
        <div className="sec-h"><h2>大家的留言</h2><span className="meta num">{items.length} 条</span></div>
        {items.length === 0 ? (
          <div className="group fb-empty">还没有留言，来写第一条</div>
        ) : (
          <div className="fb-items">
            {items.map((it) => (
              <article key={it.id} className="fb-item">
                <span className="fb-avatar">{it.nickname.charAt(0)}</span>
                <div className="fb-body">
                  <div className="fb-top">
                    <b>{it.nickname}</b>
                    {it.userId === meId && <span className="fb-mine">我</span>}
                    <span className={`fb-state ${it.status}`}>{it.status === "done" ? "已处理" : "待处理"}</span>
                    <time className="num">{fmt(it.createdAt)}</time>
                  </div>
                  <p>{it.content}</p>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
