"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { EXT_QUESTIONS, QUESTIONS } from "@/lib/mbti/bank";

const SIZES = [34, 26, 20, 26, 34];
const COLORS = ["var(--mbti-green)", "var(--mbti-green)", "#9B9BA3", "var(--mbti)", "var(--mbti)"];

export function MbtiTest({ kind }: { kind: "16" | "64" }) {
  const router = useRouter();
  const questions = kind === "64" ? [...QUESTIONS, ...EXT_QUESTIONS] : QUESTIONS;
  const [answers, setAnswers] = useState<(number | null)[]>(Array(questions.length).fill(null));
  const [idx, setIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const question = questions[idx]!;
  const isExt = "keyed" in question;
  const answered = answers.filter((a) => a !== null).length;

  const submit = async (list: (number | null)[]) => {
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/mbti/tests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers: list, kind }) });
      if (!res.ok) throw new Error();
      const d = await res.json();
      router.replace(`/mbti/result/${d.id}`);
    } catch {
      setSubmitting(false);
      setError("提交失败，请重试");
    }
  };

  const pick = (v: number) => {
    if (submitting) return;
    window.clearTimeout(timer.current);
    const next = [...answers];
    next[idx] = v;
    setAnswers(next);
    const firstEmpty = next.findIndex((a) => a === null);
    timer.current = window.setTimeout(() => {
      if (firstEmpty === -1) void submit(next);
      else setIdx(firstEmpty);
    }, 240);
  };

  const back = () => {
    window.clearTimeout(timer.current);
    if (idx > 0) setIdx(idx - 1);
  };

  if (submitting) {
    return (
      <div className="wrap app-mbti">
        <div className="q-wrap q-submit">
          <span className="spin" />
          <div className="gen-status">正在计算你的类型…</div>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap app-mbti">
      <div className="q-wrap">
        <div>
          <div className="q-meta">
            <span className="n">第 <b>{idx + 1}</b> / {questions.length} 题</span>
            <span className="done">已答 {answered} 题</span>
          </div>
          <div className="bar"><i style={{ width: `${(answered / questions.length) * 100}%`, background: "var(--mbti)" }} /></div>
        </div>

        <div className="q-card" key={question.id}>
          <div className="q-title">{question.title}</div>
          <div>
            <div className="q-traits"><span className="l">{"keyed" in question ? "很不符合" : question.left}</span><span className="r">{"keyed" in question ? "非常符合" : question.right}</span></div>
            <div className="q-dots" role="radiogroup" aria-label={question.title}>
              {SIZES.map((s, i) => (
                <button key={i} type="button" role="radio" aria-checked={answers[idx] === i + 1} aria-label={`${i + 1} 分`} className={answers[idx] === i + 1 ? "on" : ""} onClick={() => pick(i + 1)}>
                  <i style={{ "--s": `${s}px`, "--c": COLORS[i] } as React.CSSProperties} />
                </button>
              ))}
            </div>
            {!isExt && <div className="q-hint"><span>非常像左边</span><span>居中</span><span>非常像右边</span></div>}
          </div>
        </div>

        <div className="q-nav">
          <button type="button" className="text-btn" onClick={back} disabled={idx === 0} style={{ visibility: idx === 0 ? "hidden" : "visible" }}>上一题</button>
          {error && <span className="q-error">{error}</span>}
          {answered === questions.length && <button type="button" className="btn btn-fill btn-mbti btn-sm" onClick={() => submit(answers)}>提交</button>}
        </div>
      </div>
    </div>
  );
}
