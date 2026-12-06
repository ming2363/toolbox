"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/Sheet";
import { DIMENSIONS, EXT_DIMENSIONS, TYPE_META, subtypeLabel, type ExtDim, type Scores } from "@/lib/mbti/bank";

type Rec = { id: number; kind: string; type: string; scores: Scores & Partial<Record<ExtDim, number>>; interpretation: string | null; hasImage: boolean; createdAt: string; meta: { name: string; brief: string } | null };
type GenState = "loading" | "done" | "error";

const fmt = (s: string) => new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(s));

// 解读按「## 标题」分节渲染
function sections(text: string): Array<{ title: string; body: string }> {
  return text.split(/^##\s*/m).filter((s) => s.trim()).map((s) => {
    const nl = s.indexOf("\n");
    return nl === -1 ? { title: "", body: s.trim() } : { title: s.slice(0, nl).trim(), body: s.slice(nl + 1).trim() };
  });
}

function DimRow({ dim, score }: { dim: (typeof DIMENSIONS)[number] | (typeof EXT_DIMENSIONS)[number]; score: number }) {
  const pos = ((score - 8) / 32) * 100;
  const right = score > 24;
  const pole = right ? dim.right : dim.left;
  const pct = Math.round((Math.abs(score - 24) / 16) * 100);
  return (
    <div className="dim-row">
      <div className="dim-topic">{dim.topic}</div>
      <div className="dim-labels">
        <span>{!right ? <b>{dim.left.letter} {dim.left.label}</b> : `${dim.left.letter} ${dim.left.label}`}</span>
        <span>{right ? <b>{dim.right.letter} {dim.right.label}</b> : `${dim.right.letter} ${dim.right.label}`}</span>
      </div>
      <div className="dim-track"><i style={{ left: `${pos}%` }} /></div>
      <div className="dim-pct num">{pole.label} {pct}%</div>
    </div>
  );
}

export function MbtiResult({ id }: { id: string }) {
  const router = useRouter();
  const [rec, setRec] = useState<Rec | null>(null);
  const [missing, setMissing] = useState(false);
  const [interp, setInterp] = useState<GenState>("loading");
  const [img, setImg] = useState<GenState>("loading");
  const [delOpen, setDelOpen] = useState(false);
  const started = useRef(false);

  const genInterp = () => {
    setInterp("loading");
    fetch(`/api/mbti/tests/${id}/interpret`, { method: "POST" })
      .then(async (r) => { if (!r.ok) throw new Error(); const d = await r.json(); setRec((p) => (p ? { ...p, interpretation: d.text } : p)); setInterp("done"); })
      .catch(() => setInterp("error"));
  };
  const genImg = () => {
    setImg("loading");
    fetch(`/api/mbti/tests/${id}/image`, { method: "POST" })
      .then((r) => { if (!r.ok) throw new Error(); setRec((p) => (p ? { ...p, hasImage: true } : p)); setImg("done"); })
      .catch(() => setImg("error"));
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch(`/api/mbti/tests/${id}`)
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: Rec) => {
        setRec(d);
        if (d.interpretation) setInterp("done"); else genInterp();
        if (d.hasImage) setImg("done"); else genImg();
      })
      .catch(() => setMissing(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const del = async () => {
    const res = await fetch(`/api/mbti/tests/${id}`, { method: "DELETE" });
    if (res.ok) router.replace("/mbti");
    else setDelOpen(false);
  };

  if (missing) return <div className="wrap app-mbti"><div className="group empty">记录不存在或已删除</div></div>;
  if (!rec) return <div className="wrap app-mbti"><div className="q-wrap q-submit"><span className="spin" /></div></div>;

  const meta = rec.meta ?? TYPE_META[rec.type.slice(0, 4)];
  const sub = subtypeLabel(rec.type);

  return (
    <div className="wrap app-mbti">
      <div className="r-grid">
        <div className="r-left">
          <section className="type-card">
            <div className={rec.type.length > 4 ? "type-code long" : "type-code"}>{rec.type}</div>
            <div className="type-name">{meta?.name}{sub && ` · ${sub}`}</div>
            <p className="type-brief">{meta?.brief}</p>
            <div className="type-date">{fmt(rec.createdAt)}</div>
          </section>

          <section className="group">
            {DIMENSIONS.map((d) => <DimRow key={d.dim} dim={d} score={rec.scores[d.dim]} />)}
            {rec.kind === "64" && EXT_DIMENSIONS.map((d) => <DimRow key={d.dim} dim={d} score={rec.scores[d.dim] ?? 24} />)}
          </section>

          <section className="portrait">
            {rec.hasImage && img !== "error" ? (
              <img src={`/api/mbti/tests/${id}/image`} alt={`${rec.type} 人格画像`} />
            ) : img === "error" ? (
              <div className="portrait-ph">
                <div className="gen-error"><span>画像生成失败</span><button type="button" className="btn btn-sm btn-mbti-tinted" onClick={genImg}>重新生成</button></div>
              </div>
            ) : (
              <div className="portrait-ph">
                <span className="spin" />
                <div className="gen-status">AI 正在绘制你的人格画像，约需一分钟</div>
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          <section>
            <div className="sec-h"><h2>AI 解读</h2></div>
            <div className="group pad">
              {interp === "loading" && (
                <div className="interp">
                  <div className="gen-status"><span className="spin" />AI 正在结合你的作答撰写解读…</div>
                  <div className="sk-line" style={{ width: "92%" }} />
                  <div className="sk-line" style={{ width: "100%" }} />
                  <div className="sk-line" style={{ width: "78%" }} />
                  <div className="sk-line" style={{ width: "88%" }} />
                </div>
              )}
              {interp === "error" && (
                <div className="gen-error"><span>解读生成失败</span><button type="button" className="btn btn-sm btn-mbti-tinted" onClick={genInterp}>重新生成</button></div>
              )}
              {interp === "done" && rec.interpretation && (
                <div className="interp">
                  {sections(rec.interpretation).map((s, i) => (
                    <section key={i}>{s.title && <h3>{s.title}</h3>}<p>{s.body}</p></section>
                  ))}
                </div>
              )}
            </div>
          </section>

          <div className="r-actions">
            <Link className="btn btn-mbti" href={rec.kind === "64" ? "/mbti/test?kind=64" : "/mbti/test"}>再测一次</Link>
            <Link className="btn btn-gray" href="/mbti">返回列表</Link>
            <button type="button" className="danger-text" onClick={() => setDelOpen(true)}>删除记录</button>
          </div>
        </div>
      </div>

      <Sheet open={delOpen} onClose={() => setDelOpen(false)} title="删除这次测试记录？"
        right={<button className="text-btn" style={{ color: "#D0312D" }} onClick={del}>删除</button>}>
        <p style={{ fontSize: 14, color: "var(--label2)", padding: "4px 4px 12px" }}>{rec.type} · {fmt(rec.createdAt)}</p>
      </Sheet>
    </div>
  );
}
