"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { TYPE_META } from "@/lib/mbti/bank";

type TestRow = { id: number; kind: string; type: string; createdAt: string; hasImage: boolean };

const fmt = (s: string) => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(s));
const chev = <svg className="chev" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M1 1l5 5-5 5" /></svg>;

export function MbtiHome() {
  const [tests, setTests] = useState<TestRow[] | null>(null);
  useEffect(() => {
    fetch("/api/mbti/tests").then((r) => (r.ok ? r.json() : { tests: [] })).then((d) => setTests(d.tests)).catch(() => setTests([]));
  }, []);

  return (
    <div className="wrap content app-mbti">
      <div className="stack">
        <section className="mbti-hero">
          <img className="hero-illus" src="/illus/entry-mbti.svg" alt="" />
          <div className="hero-body">
            <span className="badge">16 型人格</span>
            <h2>探索你的人格类型</h2>
            <p>基于公开量表 OEJTS 1.2 的 32 道题，测出你的 MBTI 16 型人格，AI 为你的作答生成专属解读与人格画像。</p>
            <div className="mbti-steps">
              <span><b>1</b> 答 32 题</span>
              <span><b>2</b> 即时出型</span>
              <span><b>3</b> AI 解读＋画像</span>
            </div>
            <Link className="btn btn-fill" href="/mbti/test">开始测试</Link>
          </div>
        </section>
        <p className="mbti-credit">
          题库：Open Extended Jungian Type Scales 1.2（Eric Jorgenson / <a href="https://openpsychometrics.org/tests/OJTS/" target="_blank" rel="noopener noreferrer">Open Psychometrics</a>，CC BY-NC-SA 4.0）；中文翻译来自开源项目 openjung/core。
        </p>
      </div>

      <aside className="rail stack">
        <section>
          <div className="sec-h"><h2>测试记录</h2>{tests && tests.length > 0 && <span className="meta">{tests.length} 次</span>}</div>
          <div className="group">
            {tests === null && <div className="empty">加载中…</div>}
            {tests?.length === 0 && <div className="empty">还没有测试记录</div>}
            {tests?.map((t) => (
              <Link key={t.id} className="row" href={`/mbti/result/${t.id}`}>
                <span className="type-badge">{t.type}</span>
                <div className="body">
                  <div className="title">{TYPE_META[t.type]?.name ?? t.type}</div>
                  <div className="sub">{fmt(t.createdAt)}</div>
                </div>
                {chev}
              </Link>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}
