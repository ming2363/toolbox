"use client";
import { useState } from "react";

const HOT = ["我最近睡得怎么样", "按我现在的体重多久能到目标", "今天晚饭吃什么合适"];

// 首页快速健康提问条：提交后跳到健康小助手的问答页并直接提问
export function HomeAsk() {
  const [q, setQ] = useState("");
  const go = (text: string) => { if (text.trim()) location.href = `/health/ask?q=${encodeURIComponent(text.trim())}`; };
  return (
    <section>
      <div className="sec-h"><h2>快速问健康</h2><a className="link" href="/health/ask">进入问答</a></div>
      <div className="quick-ask">
        <form className="ask-box" onSubmit={(e) => { e.preventDefault(); go(q); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="问问健康助手，比如今天晚饭吃什么" autoComplete="off" />
          <button className="btn btn-fill" type="submit">提问</button>
        </form>
        <div className="hot-q"><span>常问</span>{HOT.map((h) => <button key={h} type="button" onClick={() => go(h)}>{h}</button>)}</div>
      </div>
    </section>
  );
}
