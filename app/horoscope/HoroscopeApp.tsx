"use client";
import { useEffect, useRef, useState } from "react";
import { PERIODS, PERIOD_NAMES, SIGNS, signByBirthday, signBySlug, type Period, type Sign } from "@/lib/horoscope/signs";
import type { FortuneData, Reading } from "@/lib/server/horoscope";

type Fortune = { data: FortuneData; fetchedAt: string; stale: boolean };
type Msg = { role: "user" | "assistant"; content: string; sign: string };

const glyph = (s: Sign) => s.glyph + "\uFE0E";
const fmtTime = (s: string) => new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" }).format(new Date(s));
// 模型偶尔输出 **加粗**，按 React 节点渲染，避免星号裸露
const mdBold = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((s, i) => (i % 2 ? <b key={i}>{s}</b> : s));

function Stars({ n, sm }: { n: number; sm?: boolean }) {
  return (
    <span className={`stars${sm ? " sm" : ""}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} className={i <= n ? "on" : ""} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" /></svg>
      ))}
    </span>
  );
}

const SERIES_COLORS = ["#49ACDE", "#EB89B0", "#8FBC8F", "#FFA500", "#ABD358", "#B3ADDE"];

// 近期走势：最后一个点为今天，往前推 N-1 天
function TrendChart({ trend, hidden, onToggle }: { trend: NonNullable<FortuneData["trend"]>; hidden: Record<number, boolean>; onToggle: (k: number) => void }) {
  const n = trend[0]?.data.length ?? 0;
  const days = Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.now() - (n - 1 - i) * 86400e3);
    return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" }).format(d).replace("/", "/");
  });
  const W = 600, H = 225, L = 34, R = 14, T = 14, B = 30;
  const x = (k: number) => L + (k * (W - L - R)) / Math.max(1, n - 1);
  const y = (v: number) => T + ((5 - v) / 5) * (H - T - B);
  const pts = (data: number[]) => data.map((v, j) => `${x(j)},${y(Math.max(0.2, Math.min(5, v)))}`).join(" ");
  return (
    <>
      <div className="hz-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="近期运势走势曲线">
          <defs>
            <linearGradient id="hzArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#49ACDE" stopOpacity=".16" />
              <stop offset="1" stopColor="#49ACDE" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[1, 2, 3, 4, 5].map((g) => (
            <g key={g}>
              <line x1={L} y1={y(g)} x2={W - R} y2={y(g)} stroke="#E5E5E5" strokeWidth="1" />
              <text x={L - 8} y={y(g) + 4} fontSize="10" fill="#C4C4C4" textAnchor="end">{g}</text>
            </g>
          ))}
          <line x1={x(n - 1)} y1={T} x2={x(n - 1)} y2={H - B} stroke="#4B57C4" strokeWidth="1" strokeDasharray="3 3" opacity=".45" />
          {!hidden[0] && trend[0] && (
            <polygon points={`${x(0)},${y(0.2)} ${pts(trend[0].data)} ${x(n - 1)},${y(0.2)}`} fill="url(#hzArea)" />
          )}
          {trend.map((s, k) => hidden[k] ? null : (
            <g key={s.name}>
              <polyline points={pts(s.data)} fill="none" stroke={SERIES_COLORS[k % 6]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={x(n - 1)} cy={y(Math.max(0.2, Math.min(5, s.data[n - 1] ?? 0)))} r="3" fill={SERIES_COLORS[k % 6]} />
            </g>
          ))}
          {days.map((d, j) => (j % 2 === 0 || j === n - 1) && (
            <text key={j} x={x(j)} y={H - 8} fontSize="10" fill={j === n - 1 ? "#4B57C4" : "#C4C4C4"} textAnchor="middle" fontWeight={j === n - 1 ? 700 : 400}>{j === n - 1 ? "今天" : d}</text>
          ))}
        </svg>
      </div>
      <div className="hz-legend">
        {trend.map((s, k) => (
          <button key={s.name} type="button" className={hidden[k] ? "off" : ""} onClick={() => onToggle(k)}>
            <i style={{ background: SERIES_COLORS[k % 6] }} />{s.name}
          </button>
        ))}
      </div>
    </>
  );
}

export function HoroscopeApp({ initialSign }: { initialSign: string | null }) {
  const [sign, setSign] = useState<Sign | null>(initialSign ? signBySlug(initialSign) : null);
  const [tab, setTab] = useState<Period>("today");
  const [fortunes, setFortunes] = useState<Record<string, Fortune>>({});
  const [readings, setReadings] = useState<Record<string, Reading | null>>({});
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Record<number, boolean>>({});
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const chatRef = useRef<HTMLDivElement>(null);
  const lastQ = useRef("");

  useEffect(() => {
    fetch("/api/horoscope/chats").then((r) => (r.ok ? r.json() : { messages: [] })).then((d) => setMsgs(d.messages ?? [])).catch(() => {});
  }, []);

  const key = sign ? `${sign.slug}:${tab}` : "";
  useEffect(() => {
    if (!sign || fortunes[key]) return;
    let dead = false;
    setLoading(true); setErr(null);
    fetch(`/api/horoscope/fortune?sign=${sign.slug}&period=${tab}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d?.message ?? "运势获取失败"); return d; })
      .then((d) => { if (!dead) setFortunes((f) => ({ ...f, [key]: { data: d.data, fetchedAt: d.fetchedAt, stale: d.stale } })); })
      .catch((e) => { if (!dead) setErr(e.message ?? "运势获取失败"); })
      .finally(() => { if (!dead) setLoading(false); });
    return () => { dead = true; };
  }, [sign, tab, key, fortunes]);

  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight }); }, [msgs, streaming]);

  // 白桃风格改写：与运势并行拉取；undefined=生成中，null=失败回退原始详解
  useEffect(() => {
    if (!sign || readings[key] !== undefined) return;
    let dead = false;
    fetch(`/api/horoscope/reading?sign=${sign.slug}&period=${tab}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(); return d; })
      .then((d) => { if (!dead) setReadings((s) => ({ ...s, [key]: d.reading ?? null })); })
      .catch(() => { if (!dead) setReadings((s) => ({ ...s, [key]: null })); });
    return () => { dead = true; };
  }, [sign, tab, key, readings]);

  async function pick(s: Sign) {
    setSign(s); setTab("today"); setHidden({}); setErr(null);
    await fetch("/api/horoscope/me", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ sign: s.slug }) }).catch(() => {});
  }

  async function send(q: string) {
    const question = q.trim();
    if (!question || streaming || !sign) return;
    lastQ.current = question;
    setDraft(""); setChatErr(null); setStreaming(true);
    setMsgs((m) => [...m, { role: "user", content: question, sign: sign.slug }, { role: "assistant", content: "", sign: sign.slug }]);
    try {
      const res = await fetch("/api/horoscope/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, period: tab }) });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => null);
        throw new Error(d?.message ?? "回答失败，请重试");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          const payload = line.startsWith("data:") ? line.slice(5).trim() : "";
          if (!payload || payload === "[DONE]") continue;
          try {
            const delta = JSON.parse(payload).choices?.[0]?.delta?.content ?? "";
            if (delta) setMsgs((m) => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1]!, content: c[c.length - 1]!.content + delta }; return c; });
          } catch { /* 非 JSON 行忽略 */ }
        }
      }
      setMsgs((m) => (m[m.length - 1]?.content ? m : m.slice(0, -1)));
    } catch (e) {
      setMsgs((m) => (m[m.length - 1]?.role === "assistant" && !m[m.length - 1]?.content ? m.slice(0, -1) : m));
      setChatErr(e instanceof Error ? e.message : "连接中断，请重试");
    } finally {
      setStreaming(false);
    }
  }

  async function clearChat() {
    setMsgs([]); setChatErr(null);
    await fetch("/api/horoscope/chats", { method: "DELETE" }).catch(() => {});
  }

  if (!sign) {
    return (
      <div className="wrap app-hz">
        <section className="hz-intro">
          <img src="/illus/entry-horoscope.svg" alt="" />
          <div className="body">
            <span className="badge">十二星座 · 每日更新</span>
            <h2>看看今天的星象节奏</h2>
            <p>今日、明日、本周、本月、今年五个周期的运势详解与走势曲线，还可以围绕运势向 AI 追问。</p>
          </div>
        </section>
        <section className="group pad">
          <div className="sec-h" style={{ padding: "0 0 12px" }}><h2>选择你的星座</h2></div>
          <div className="hz-grid">
            {SIGNS.map((s) => (
              <button key={s.slug} type="button" className="hz-cell" onClick={() => pick(s)}>
                <span className="g">{glyph(s)}</span><span className="n">{s.name}</span><span className="d">{s.range}</span>
              </button>
            ))}
          </div>
          <div className="hz-bday">
            <label htmlFor="hz-bday">按生日判定</label>
            <input id="hz-bday" type="date" onChange={(e) => {
              const v = e.target.value; if (!v) return;
              const [, m, d] = v.split("-").map(Number);
              const s = signByBirthday(m!, d!);
              if (s) pick(s);
            }} />
          </div>
        </section>
      </div>
    );
  }

  const f = fortunes[key];
  const match = SIGNS.find((x) => x.name === sign.match)!;
  const shown = msgs.filter((m) => m.sign === sign.slug);
  const weekRange = (() => {
    const now = new Date();
    const mon = new Date(now.getTime() - ((now.getDay() + 6) % 7) * 86400e3);
    const sun = new Date(mon.getTime() + 6 * 86400e3);
    const fm = (d: Date) => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", timeZone: "Asia/Shanghai" }).format(d);
    return `${fm(mon)} – ${fm(sun)}`;
  })();

  return (
    <div className="wrap content app-hz">
      <div className="stack hz-layout">
        <section className="hz-hero">
          <span className="glyph">{glyph(sign)}</span>
          <div>
            <h2>{sign.name}</h2>
            <div className="range">{sign.range}</div>
            <div className="tags"><span>{sign.element}</span><span>守护星 · {sign.planet}</span></div>
          </div>
          <button type="button" className="hz-switch" onClick={() => setSign(null)}>切换星座</button>
        </section>

        <section className="group">
          <div className="pad" style={{ paddingBottom: 8 }}>
            <div className="seg">
              {PERIODS.map((p) => (
                <button key={p} type="button" className={tab === p ? "on" : ""} onClick={() => { setTab(p); setHidden({}); }}>{PERIOD_NAMES[p]}</button>
              ))}
            </div>
          </div>
          {loading && !f && <div className="hz-skel"><i /><i /><i /><i /></div>}
          {err && !f && (
            <div className="hz-err"><span>{err}</span><button type="button" className="btn" onClick={() => setFortunes((x) => { const c = { ...x }; delete c[key]; return c; })}>重试</button></div>
          )}
          {f && f.data.stars && (
            <>
              <div style={{ paddingTop: 6 }}>
                {([["综合运势", f.data.stars.all], ["爱情运势", f.data.stars.love], ["事业学业", f.data.stars.work], ["财富运势", f.data.stars.money], ...(f.data.stars.health != null ? [["健康指数", f.data.stars.health] as [string, number]] : [])] as Array<[string, number]>).map(([k, n]) => (
                  <div key={k} className="hz-srow"><span className="k">{k}</span><Stars n={n} /><span className="v">{n} / 5</span></div>
                ))}
              </div>
              {f.data.indices && (
                <div className="hz-idx" style={{ gridTemplateColumns: `repeat(${[f.data.indices.health, f.data.indices.talk].filter((v) => v != null).length},1fr)` }}>
                  {f.data.indices.health != null && <div className="c"><div className="v num">{f.data.indices.health}%</div><div className="k">健康指数</div></div>}
                  {f.data.indices.talk != null && <div className="c"><div className="v num">{f.data.indices.talk}%</div><div className="k">商谈指数</div></div>}
                </div>
              )}
              {f.data.lucky && (
                <div className="hz-lucky" style={{ gridTemplateColumns: `repeat(${[f.data.lucky.color, f.data.lucky.number, f.data.lucky.match].filter((v) => v != null).length},1fr)` }}>
                  {f.data.lucky.color && <div className="c"><div className="k">幸运颜色</div><div className="v">{f.data.lucky.color}</div></div>}
                  {f.data.lucky.number != null && <div className="c"><div className="k">幸运数字</div><div className="v num">{f.data.lucky.number}</div></div>}
                  {f.data.lucky.match && <div className="c"><div className="k">{tab === "today" || tab === "tomorrow" ? "速配星座" : "幸运星座"}</div><div className="v">{f.data.lucky.match}</div></div>}
                </div>
              )}
              {f.data.quote && <div className="hz-quote">短评 · <b>{f.data.quote}</b></div>}
            </>
          )}
          {f && tab !== "today" && tab !== "tomorrow" && (
            <div className="hz-period">{tab === "week" ? weekRange : tab === "month" ? new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", timeZone: "Asia/Shanghai" }).format(new Date()) : `${new Date().getFullYear()}年`}</div>
          )}
          {f && (
            <>
              <div className="hz-sub">{PERIOD_NAMES[tab]}运势{f.data.dateLabel ? ` · ${f.data.dateLabel}` : ""}</div>
              {readings[key] ? (
                <div className="hz-reading">
                  <p className="lead">{readings[key]!.opening}</p>
                  {readings[key]!.sections.map((s) => <p key={s.key}>{s.text}</p>)}
                  <p className="slogan">{sign!.name}好运口号：{readings[key]!.slogan}</p>
                </div>
              ) : readings[key] === undefined ? (
                <div className="hz-reading loading"><p className="muted">AI 正在撰写{PERIOD_NAMES[tab]}运势…</p><i /><i /><i /></div>
              ) : (
                <div className="hz-paras">
                  {f.data.paras.map((p) => (
                    <div key={p.title} className="hz-para"><div className="t"><i style={{ background: p.color }} />{p.title}</div><p>{p.text}</p></div>
                  ))}
                </div>
              )}
              {f.data.trend && (
                <>
                  <div className="hz-sub">近期运势走势</div>
                  <TrendChart trend={f.data.trend} hidden={hidden} onToggle={(k) => setHidden((h) => ({ ...h, [k]: !h[k] }))} />
                </>
              )}
            </>
          )}
          {f && (
            <div className="hz-credit">基础运势来源：<a href="https://www.xzw.com/" target="_blank" rel="noopener noreferrer">星座屋</a> · 更新于 {fmtTime(f.fetchedAt)}</div>
          )}
        </section>
      </div>

      <aside className="rail stack hz-rail">
        <section className="group hz-ai">
          <div className="sec-h"><h2>AI 问答</h2><span className="ai-tag">AI</span>{shown.length > 0 && <button type="button" className="hz-clear" onClick={clearChat}>清空</button>}</div>
          <div className="hz-ctx">{sign.name} · {PERIOD_NAMES[tab]}运势 · deepseek-v4.1-flash</div>
          {shown.length === 0 && !streaming && (
            <div className="hz-chips">
              {[`解读${PERIOD_NAMES[tab]}运势`, "财运怎么样", "适合换工作吗"].map((q) => (
                <button key={q} type="button" onClick={() => send(q)}>{q}</button>
              ))}
            </div>
          )}
          {(shown.length > 0 || streaming) && (
            <div className="hz-chat" ref={chatRef}>
              {shown.map((m, i) => <div key={i} className={`hz-msg ${m.role === "user" ? "user" : "ai"}`}>{m.role === "user" ? m.content : mdBold(m.content)}</div>)}
              {streaming && msgs[msgs.length - 1]?.content === "" && <div className="hz-loading"><i />正在结合{PERIOD_NAMES[tab]}运势思考…</div>}
              {chatErr && <div className="hz-msg ai err">{chatErr}</div>}
              {chatErr && <button type="button" className="hz-retry" onClick={() => send(lastQ.current)}>重试</button>}
            </div>
          )}
          <div className="hz-ask">
            <input value={draft} disabled={streaming} placeholder={`问问${sign.name}的运势…`} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(draft); }} />
            <button type="button" className="send" disabled={streaming || !draft.trim()} aria-label="发送" onClick={() => send(draft)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          </div>
        </section>

        <section className="group hz-profile">
          <div className="sec-h"><h2>星座档案</h2></div>
          <p>{sign.traits}</p>
          <div className="hz-keys">{sign.keys.map((k) => <span key={k}>{k}</span>)}</div>
          <div className="hz-match"><span className="g">{glyph(match)}</span>速配星座 · {match.name}<span className="muted">{match.range}</span></div>
        </section>
      </aside>
    </div>
  );
}
