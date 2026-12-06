"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { TYPE_META, subtypeLabel } from "@/lib/mbti/bank";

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
            <span className="badge">16 / 64 型人格</span>
            <h2>探索你的人格类型</h2>
            <p>16 型用公开量表 OEJTS 1.2 测出人格类型；64 型加测果断与待人两个亚型维度。AI 为你的作答生成专属解读与人格画像。</p>
            <div className="mbti-steps">
              <span><b>1</b> 答题</span>
              <span><b>2</b> 即时出型</span>
              <span><b>3</b> AI 解读＋画像</span>
            </div>
            <div className="hero-cta">
              <Link className="btn btn-fill" href="/mbti/test">16 型 · 32 题</Link>
              <Link className="btn btn-mbti-tinted" href="/mbti/test?kind=64">64 型 · 48 题</Link>
            </div>
          </div>
        </section>
        <p className="mbti-credit">
          16 型题库：Open Extended Jungian Type Scales 1.2（Eric Jorgenson / <a href="https://openpsychometrics.org/tests/OJTS/" target="_blank" rel="noopener noreferrer">Open Psychometrics</a>，CC BY-NC-SA 4.0），中文翻译来自开源项目 openjung/core。
          64 型附加题：IPIP Big-Five Factor Markers（Lewis Goldberg / <a href="https://ipip.ori.org/newBigFive5broadKey.htm" target="_blank" rel="noopener noreferrer">ipip.ori.org</a>，公有领域），中文为本应用翻译；A/O、H/C 维度映射为本应用设计，非官方 64 型计分。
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
                <span className={t.type.length > 4 ? "type-badge long" : "type-badge"}>{t.type}</span>
                <div className="body">
                  <div className="title">{TYPE_META[t.type.slice(0, 4)]?.name ?? t.type}{subtypeLabel(t.type) && ` · ${subtypeLabel(t.type)}`}</div>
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
