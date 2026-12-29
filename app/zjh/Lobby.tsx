"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { HAND_TYPES } from "@/lib/zjh/cards";
import type { LevelKey } from "@/lib/zjh/config";
import type { GameView } from "@/lib/zjh/view";
import { api, type Setup } from "./api";
import { Avatar, Bust, Ic } from "./parts";
import { CharactersSheet, RulesSheet } from "./Sheets";
import { sfx, unlock } from "./sound";

type Prefs = { picks: string[]; level: LevelKey; own: Record<string, LevelKey>; chips: number; ante: number; maxRounds: number; name: string };
const KEY = "zjh_prefs";

export function Lobby({ setup, onSetup, onEnter }: { setup: Setup; onSetup: (s: Setup) => void; onEnter: (g: GameView) => void }) {
  const roster = setup.characters.filter((c) => c.enabled);
  const { defaults: d, options, levels, stats } = setup;
  const [p, setP] = useState<Prefs>({ picks: d.picks, level: d.level, own: {}, chips: d.chips, ante: d.ante, maxRounds: d.maxRounds, name: d.playerName });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<"rules" | "chars" | null>(null);

  // 记住上次的选择；已经下架的角色和不可用的难度自动剔除
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
      const ok = (k: unknown): k is LevelKey => levels.some((l) => l.key === k);
      const pick = (v: unknown, list: number[], def: number) => (list.includes(v as number) ? (v as number) : def);
      setP({
        picks: Array.isArray(s.picks) ? s.picks : d.picks,
        level: ok(s.level) ? s.level : d.level,
        own: Object.fromEntries(Object.entries(s.own ?? {}).filter(([, v]) => ok(v))),
        chips: pick(s.chips, options.chips, d.chips), ante: pick(s.ante, options.ante, d.ante), maxRounds: pick(s.maxRounds, options.maxRounds, d.maxRounds),
        name: typeof s.name === "string" && s.name ? s.name.slice(0, 8) : d.playerName,
      });
    } catch { /* 存的内容坏了就用默认值 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const picks = p.picks.filter((c) => roster.some((r) => r.code === c)).slice(0, 8);
  const set = (x: Partial<Prefs>) => { unlock(); sfx("tap"); setP((o) => ({ ...o, ...x })); };
  const toggle = (code: string) => {
    if (picks.includes(code)) set({ picks: picks.filter((x) => x !== code) });
    else if (picks.length < 8) set({ picks: [...picks, code] });
  };
  const cycle = (code: string) => {
    const cur = levels.findIndex((l) => l.key === (p.own[code] ?? p.level));
    set({ own: { ...p.own, [code]: levels[(cur + 1) % levels.length]!.key } });
  };

  const enter = async (fn: () => Promise<GameView>) => {
    unlock(); sfx("raise");
    setBusy(true); setError("");
    try { onEnter(await fn()); } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const start = () => enter(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...p, picks })); } catch { /* 存不下就不记，不影响开局 */ }
    return api<GameView>("/games", {
      level: p.level, chips: p.chips, ante: p.ante, maxRounds: p.maxRounds, playerName: p.name.trim() || d.playerName,
      players: roster.filter((c) => picks.includes(c.code)).map((c) => ({ code: c.code, level: p.own[c.code] ?? p.level })),
    });
  });

  const seg = (label: string, vals: number[], cur: number, k: "chips" | "ante" | "maxRounds", unit = "") => (
    <div className="lb-opt"><span>{label}</span><div className="seg">{vals.map((v) => <button key={v} className={v === cur ? "on" : ""} onClick={() => set({ [k]: v })}>{v}{unit}</button>)}</div></div>
  );

  return (
    <div className="zjh lobby">
      <nav className="lb-nav">
        <a className="z-ic" href="/" aria-label="返回百宝箱"><Ic n="back" /></a>
        <span />
        {setup.isAdmin && <button className="z-ic" aria-label="角色设置" onClick={() => setSheet("chars")}><Ic n="gear" /></button>}
        <button className="z-ic" aria-label="玩法规则" onClick={() => setSheet("rules")}><Ic n="help" /></button>
      </nav>
      <main className="lb-main">
        <header className="lb-title"><h1>炸金花</h1><p>{picks.length ? `${roster.filter((c) => picks.includes(c.code)).map((c) => c.name).join("、")}在等你` : "今晚跟谁打"}</p></header>

        <section className="lb-panel">
          <div className="lb-h"><h2>挑对手</h2><span>{picks.length} 位上桌</span>
            <button onClick={() => set({ picks: picks.length === Math.min(8, roster.length) ? [] : roster.slice(0, 8).map((c) => c.code) })}>{picks.length === Math.min(8, roster.length) ? "清空" : "全部"}</button>
          </div>
          <div className="lb-grid">
            {roster.map((c) => {
              const on = picks.includes(c.code);
              const lv = levels.find((l) => l.key === (p.own[c.code] ?? p.level));
              return (
                <div key={c.code} className={`lb-c ${on ? "on" : ""}`} style={{ "--ac": c.color } as CSSProperties}>
                  <button className="lb-pick" aria-pressed={on} onClick={() => toggle(c.code)}>
                    <Bust avatar={c.avatar} name={c.name} />
                    <span><b>{c.name}</b><small>{c.tagline}</small>{c.model && <em>{c.model}</em>}</span>
                  </button>
                  {on && <button className={`lb-lv lv-${lv?.key}`} aria-label={`${c.name}的难度：${lv?.label}`} onClick={() => cycle(c.code)}>{lv?.label}</button>}
                </div>
              );
            })}
          </div>

          <div className="lb-h"><h2>难度</h2></div>
          <div className="lb-levels">
            {levels.map((l) => (
              <button key={l.key} className={`lv-${l.key} ${p.level === l.key ? "on" : ""}`} onClick={() => set({ level: l.key, own: {} })}><b>{l.label}</b><small>{l.desc}</small></button>
            ))}
          </div>

          <div className="lb-opts">
            {seg("筹码", options.chips, p.chips, "chips")}
            {seg("底注", options.ante, p.ante, "ante")}
            {seg("封顶", options.maxRounds, p.maxRounds, "maxRounds", " 轮")}
            <label className="lb-opt"><span>称呼</span><input value={p.name} maxLength={8} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
          </div>
        </section>

        {stats.hands > 0 && (
          <section className="lb-panel lb-stats">
            <div className="lb-h"><h2>我的战绩</h2></div>
            <div className="st-row">
              <div><b>{stats.hands}</b><span>局数</span></div>
              <div><b>{Math.round((stats.wins / stats.hands) * 100)}%</b><span>胜率</span></div>
              <div><b className={stats.net >= 0 ? "up" : "down"}>{stats.net > 0 ? "+" : ""}{stats.net.toLocaleString()}</b><span>净赢</span></div>
              <div><b>{HAND_TYPES[stats.bestType]}</b><span>最大牌</span></div>
            </div>
            {stats.curve.length > 1 && <Curve data={stats.curve} />}
            <ul className="st-rivals">
              {stats.rivals.slice(0, 8).map((r) => {
                const c = setup.characters.find((x) => x.code === r.key);
                return <li key={r.key}>{c && <Avatar avatar={c.avatar} name={c.name} color={c.color} />}<b>{r.name}</b><span>交手 {r.hands} 局，赢走你 {r.beatMe} 局</span><i className={r.net >= 0 ? "up" : "down"}>{r.net > 0 ? "+" : ""}{r.net.toLocaleString()}</i></li>;
              })}
            </ul>
          </section>
        )}
      </main>

      <footer className="lb-foot">
        {error && <p className="lb-err" role="alert">{error}</p>}
        {setup.currentGameId && <button className="z-btn line" disabled={busy} onClick={() => enter(() => api<GameView>(`/games/${setup.currentGameId}`))}>回到上一桌</button>}
        <button className="z-btn gold big" disabled={busy || !picks.length} onClick={start}>{busy ? "正在入座" : picks.length ? "开一桌" : "先挑一位对手"}</button>
      </footer>

      {sheet === "rules" && <RulesSheet onClose={() => setSheet(null)} />}
      {sheet === "chars" && <CharactersSheet setup={setup} onClose={() => setSheet(null)} onSaved={(characters) => onSetup({ ...setup, characters })} />}
    </div>
  );
}

function Curve({ data }: { data: number[] }) {
  const all = [0, ...data], lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const y = (v: number) => 56 - ((v - lo) / span) * 50;
  const line = all.map((v, i) => `${((i / (all.length - 1)) * 300).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg className="st-curve" viewBox="0 0 300 62" preserveAspectRatio="none" role="img" aria-label={`最近 ${data.length} 局累计输赢 ${data.at(-1)}`}>
      <line x1="0" x2="300" y1={y(0)} y2={y(0)} /><polyline points={line} />
    </svg>
  );
}
