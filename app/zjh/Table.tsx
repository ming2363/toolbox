"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { equity, HAND_TYPES, describe } from "@/lib/zjh/cards";
import type { ActionType, Legal, LogEntry } from "@/lib/zjh/engine";
import type { GameView, SeatView } from "@/lib/zjh/view";
import { api, ApiError, type StepView } from "./api";
import { centerIn, flyChips, Particles, shake, sleep } from "./fx";
import { sayFont, tableLayout } from "./seating";
import { Bust, Ic, Num, PlayingCard, StateMark, stateOf } from "./parts";
import { Pile, TableTop } from "./scene";
import { actionText, ReplaySheet, RulesSheet } from "./Sheets";
import { isMuted, loadMuted, setMuted, sfx, unlock } from "./sound";

type Versus = { a: SeatView; b: SeatView; loser: number; stage: 0 | 1 };
type Banner = { title: string; sub: string; tone: "win" | "lose" | "big" };
type Bubble = { text: string; id: number };

export function Table({ initial, onLeave }: { initial: GameView; onLeave: () => void }) {
  const [view, setView] = useState(initial);
  const [labels, setLabels] = useState<Record<number, { text: string; type: string; id: number }>>({});
  const [bubbles, setBubbles] = useState<Record<number, Bubble>>({});
  const [versus, setVersus] = useState<Versus | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [settled, setSettled] = useState(!!initial.hand.result);
  const [menu, setMenu] = useState<"raise" | "compare" | null>(null);
  const [peeled, setPeeled] = useState(initial.seats[0]!.looked || !!initial.hand.result);
  const [sheet, setSheet] = useState<"replay" | "rules" | "leave" | null>(null);
  const [mute, setMute] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0, top: 0, dock: 0 });

  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null);
  const pot = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), seatEls = useRef<(HTMLElement | null)[]>([]);
  const fx = useRef<Particles | null>(null);
  const epoch = useRef(0); // 换一次就作废之前在途的循环
  const uid = useRef(0);
  const latest = useRef(initial);
  const show = useCallback((v: GameView) => { latest.current = v; setView(v); }, []);
  const id = initial.id;

  useEffect(() => { setMute(loadMuted()); }, []);
  useLayoutEffect(() => {
    fx.current = new Particles(canvas.current!);
    const el = root.current!, [bar, dock] = [el.querySelector<HTMLElement>(".tb-top")!, el.querySelector<HTMLElement>(".dock")!];
    const ro = new ResizeObserver(() => {
      const b = { w: el.clientWidth, h: el.clientHeight, top: bar.offsetHeight, dock: dock.offsetHeight };
      setBox((o) => (o.w === b.w && o.h === b.h && o.top === b.top && o.dock === b.dock ? o : b));
    });
    [el, bar, dock].forEach((x) => ro.observe(x));
    return () => { ro.disconnect(); fx.current?.stop(); };
  }, []);

  const say = useCallback((seat: number, text: string) => {
    const b = { text, id: ++uid.current };
    setBubbles((o) => ({ ...o, [seat]: b }));
    setTimeout(() => setBubbles((o) => { if (o[seat]?.id !== b.id) return o; const n = { ...o }; delete n[seat]; return n; }), 2600 + text.length * 110);
  }, []);
  const notice = useCallback((t: string) => { setToast(t); setTimeout(() => setToast((o) => (o === t ? "" : o)), 2600); }, []);

  /* ---------- 播放一段牌局变化 ---------- */
  const play = useCallback(async (prev: GameView, next: GameView, ep: number) => {
    const alive = () => epoch.current === ep;
    const entries = next.hand.log.filter((e) => e.seq > prev.hand.seq);
    const quick = entries.length > 4; // 快进时只看结果
    for (const e of quick ? [] : entries) {
      if (!alive()) return;
      await playEntry(e, next);
    }
    if (!alive()) return;
    show(next);
    setLabels((o) => Object.fromEntries(Object.entries(o).filter(([i]) => next.seats[+i]!.status !== "active" || !next.hand.result)));
    if (next.hand.result) await finish(next, alive);

    async function playEntry(e: LogEntry, to: GameView) {
      const el = seatEls.current[e.seat], unit = to.hand.ante;
      if (e.type === "showdown") return;
      setLabels((o) => ({ ...o, [e.seat]: { text: actionText(e, (i) => to.seats[i]!.name), type: e.type, id: ++uid.current } }));
      if (e.say) say(e.seat, e.say);
      if (e.cost > 0 && el && pot.current && layer.current) flyChips(layer.current, el, pot.current, Math.ceil(Math.log2(e.cost / unit + 1)) + 1);
      const talk = e.say ? 450 : 0;
      switch (e.type) {
        case "look": sfx("flip"); await sleep(520); break;
        case "fold": sfx("fold"); await sleep(480 + talk); break;
        case "call": sfx("chip"); await sleep(620 + talk); break;
        case "raise":
          sfx("raise");
          if (e.unit >= unit * 5) shake(stage.current, 7);
          if (el && layer.current) { const c = centerIn(layer.current, el); fx.current!.sparks(c.x, c.y, e.unit >= unit * 5 ? 44 : 20); }
          await sleep(860 + talk); break;
        case "allin":
          sfx("allin"); shake(stage.current, 12);
          if (el && layer.current) { const c = centerIn(layer.current, el); fx.current!.sparks(c.x, c.y, 90, undefined, 620); }
          await sleep(1200 + talk); break;
        case "compare": {
          sfx("chip"); await sleep(500 + talk);
          // 自己参与的比牌能看到双方的牌，别人的只看得到输赢
          const pick = (i: number): SeatView => (e.seat === 0 || e.target === 0 ? to.seats[i]! : { ...to.seats[i]!, cards: null, type: null });
          sfx("versus");
          setVersus({ a: pick(e.seat), b: pick(e.target!), loser: e.loser!, stage: 0 });
          await sleep(1250);
          if (!alive()) return;
          setVersus((v) => v && { ...v, stage: 1 });
          shake(root.current, 9);
          sfx(e.loser === 0 ? "lose" : "raise");
          await sleep(e.seat === 0 || e.target === 0 ? 1900 : 1050);
          setVersus(null);
          break;
        }
      }
    }
  }, [say, show]);

  const finish = async (v: GameView, alive: () => boolean) => {
    const r = v.hand.result!;
    setMenu(null); setPeeled(true);
    sfx("flip");
    await sleep(950);
    if (!alive()) return;
    for (const p of r.payouts) {
      const el = seatEls.current[p.seat];
      if (el && pot.current && layer.current) flyChips(layer.current, pot.current, el, 12, 30);
    }
    const mine = r.winners.includes(0);
    const names = r.winners.map((i) => (i === 0 ? "你" : v.seats[i]!.name)).join("、");
    const top = r.winners[0]!;
    const sub = r.reason === "last" ? "其他人都弃牌了" : r.desc[top]!;
    setBanner({ title: mine ? "赢了" : `${names} 收池`, sub, tone: mine ? "win" : "lose" });
    if (mine) { sfx("win"); fx.current!.coins(v.hand.pot > v.startChips ? 130 : 70); } else sfx("lose");
    await sleep(1500);
    if (!alive()) return;
    setBanner(null); setSettled(true);
  };

  /* ---------- 让对手一个个行动，直到轮到真人 ---------- */
  const drive = useCallback(async (start: GameView, prepare?: Promise<unknown>) => {
    const ep = ++epoch.current;
    const alive = () => epoch.current === ep;
    let cur = start, fails = 0;
    const mustGo = (v: GameView) => !v.hand.result && v.hand.turn !== 0 && v.status === "playing";
    const ask = () => api<StepView>(`/games/${id}/step`, {}).then((v) => ({ v }), (e: Error) => ({ e }));
    let ahead = mustGo(cur) ? ask() : null; // 播动画的同时先去要下一步
    await prepare;
    while (alive() && ahead) {
      const got: { v?: StepView; e?: Error } = await ahead;
      if (!alive()) return;
      if (!got.v) {
        if (got.e instanceof ApiError && got.e.status < 500) { notice(got.e.message); return; }
        if (++fails === 2) notice("网络不稳，正在重连");
        await sleep(Math.min(8000, 1000 * fails));
        ahead = ask();
        continue;
      }
      fails = 0;
      const next = got.v;
      ahead = mustGo(next) ? ask() : null;
      if (next.hand.seq === cur.hand.seq && next.hand.no === cur.hand.no) { if (next.status === "ended") show(next); continue; }
      await play(cur, next, ep);
      cur = next;
    }
    if (alive() && !cur.hand.result && cur.hand.turn === 0 && cur.status === "playing") { sfx("turn"); navigator.vibrate?.(18); }
  }, [id, notice, play]);

  const dealIn = useCallback((v: GameView) => {
    setSettled(false); setLabels({}); setBubbles({}); setBanner(null); setMenu(null); setPeeled(false);
    show(v);
    for (let i = 0; i < Math.min(9, v.seats.length * 3); i++) setTimeout(() => sfx("deal"), i * 75);
    const broke = v.hand.topups.filter((k) => k !== v.seats[0]!.key).map((k) => v.seats.find((s) => s.key === k)!.name);
    if (broke.length) notice(`${broke.join("、")}输光了，又拿了 ${v.startChips} 回来`);
    return sleep(350 + v.seats.length * 3 * 70);
  }, [notice, show]);

  useEffect(() => {
    // 新开的一局从发牌动画开始；中途回来的直接接着打
    const fresh = initial.hand.seq === 0 && !initial.hand.result;
    void drive(initial, fresh ? dealIn(initial) : undefined);
    const wake = () => { if (document.visibilityState === "visible" && !latest.current.hand.result && latest.current.hand.turn !== 0) void drive(latest.current); };
    document.addEventListener("visibilitychange", wake);
    return () => { epoch.current++; document.removeEventListener("visibilitychange", wake); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- 真人操作 ---------- */
  // 出错后以服务器上的牌局为准重新接上
  const recover = async (e: Error, ep: number) => {
    notice(e.message);
    const v = await api<GameView>(`/games/${id}`).catch(() => null);
    if (v && epoch.current === ep) { show(v); setSettled(!!v.hand.result); setPeeled(v.seats[0]!.looked || !!v.hand.result); void drive(v); }
  };
  const act = async (type: ActionType, more: { to?: number; target?: number } = {}) => {
    if (busy) return;
    unlock(); setBusy(true); setMenu(null);
    if (type !== "look") setPeeled(true);
    const prev = latest.current, ep = ++epoch.current;
    try {
      const next = await api<GameView>(`/games/${id}/action`, { seq: prev.hand.seq, type, ...more });
      if (epoch.current !== ep) return;
      if (type === "look") {
        sfx("flip"); setPeeled(false); show(next);
        if (next.hand.turn !== 0) void drive(next); // 这桌在别的窗口已经往下走了
      } else {
        const go = play(prev, next, ep);
        if (next.hand.result) await go;
        else { await go; if (epoch.current === ep) void drive(next); }
      }
    } catch (e) { await recover(e as Error, ep); } finally { setBusy(false); }
  };
  const fast = async () => {
    if (busy) return;
    unlock(); setBusy(true);
    const ep = ++epoch.current;
    try {
      const next = await api<GameView>(`/games/${id}/step`, { fast: true });
      if (epoch.current !== ep) return;
      await play(latest.current, next, ep);
      // 正好有一步先落了地，快进没成，就接着打
      if (!next.hand.result && epoch.current === ep) void drive(next);
    } catch (e) { await recover(e as Error, ep); } finally { setBusy(false); }
  };
  const next = async () => {
    if (busy) return;
    unlock(); setBusy(true);
    const ep = ++epoch.current;
    try {
      const v = await api<GameView>(`/games/${id}/next`, { handNo: latest.current.hand.no });
      if (epoch.current === ep) void drive(v, dealIn(v));
    } catch (e) { await recover(e as Error, ep); } finally { setBusy(false); }
  };
  const leave = async (end: boolean) => {
    epoch.current++;
    if (end) await api(`/games/${id}`, {}, "DELETE").catch(() => {});
    onLeave();
  };
  // 搓开第三张：牌型够大就炸一下
  const reveal = useCallback(() => {
    const type = latest.current.seats[0]!.type;
    setPeeled(true);
    sfx("flip");
    if (type === null || type < 2) return;
    setTimeout(() => {
      const el = seatEls.current[0];
      if (!el || !layer.current) return; // 已经离开牌桌
      sfx("big"); shake(root.current, 9);
      setBanner({ title: HAND_TYPES[type]!, sub: "", tone: "big" });
      const c = centerIn(layer.current, el);
      fx.current!.sparks(c.x, c.y - 60, 60 + type * 30, undefined, 560 + type * 60);
      setTimeout(() => setBanner((b) => (b?.tone === "big" ? null : b)), 1300);
    }, 220);
  }, []);

  const { seats, hand, legal } = view;
  const me = seats[0]!;
  const rivals = seats.slice(1);
  const count = rivals.length;
  const l = useMemo(() => (box.w ? tableLayout(count, box.w, box.h, box.top, box.dock) : null), [count, box]);
  const over = !!hand.result;
  const iWon = over && hand.result!.winners.includes(0);
  const closed = view.status === "ended"; // 在别处开了新桌，这桌就散了
  const myTurn = !!legal && !busy && !closed;
  const out = !over && (me.status === "folded" || me.status === "lost" || me.status === "allin");
  const canPeel = me.looked && !peeled && !over;

  return (
    <div className="zjh table" ref={root}>
      <header className="tb-top">
        <button className="z-ic" aria-label="离开牌桌" onClick={() => setSheet("leave")}><Ic n="back" /></button>
        <div className="tb-info"><b>第 {hand.no} 局</b><span>第 {hand.round}/{hand.maxRounds} 轮</span></div>
        <button className="z-ic" aria-label="牌局经过" onClick={() => setSheet("replay")}><Ic n="log" /></button>
        <button className="z-ic" aria-label="玩法规则" onClick={() => setSheet("rules")}><Ic n="help" /></button>
        <button className="z-ic" aria-label={mute ? "打开声音" : "关闭声音"} onClick={() => { unlock(); setMuted(!isMuted()); setMute(isMuted()); }}><Ic n={mute ? "mute" : "sound"} /></button>
      </header>

      <div className={`tb-stage ${over ? "over" : ""} ${menu === "compare" ? "picking" : ""} ${l?.wide ? "wide" : "tall"}`} ref={stage}
        style={l ? { "--bw": `${l.bw}px`, "--bh": `${l.bh}px`, "--pw": `${l.pw}px`, "--ph": `${l.ph}px`, "--cw": `${l.cw}px`, "--fs": `${l.font}px`, "--k": l.k } as CSSProperties : undefined}>
        {l && <>
          <TableTop l={l} w={box.w} h={box.h} />
          <div className="pot" style={{ left: l.pot.x, top: l.pot.y, width: l.pot.w, height: l.pot.h }}>
            {!(over && settled) && <>
              <div className="pot-area" ref={pot}><Pile pot={hand.pot} ante={hand.ante} w={l.pot.w} h={l.pot.h * 0.7} size={Math.max(18, l.cw * 0.95)} /></div>
              <p><span>底池</span><strong><Num v={hand.pot} /></strong><span>单注 {hand.unit}</span></p>
            </>}
          </div>
          {l.spots.map((p, k) => {
            const s = rivals[k]!, lab = labels[s.i], target = menu === "compare" && !!legal?.compareTargets.includes(s.i);
            const thinking = !over && hand.thinking.includes(s.i), dead = s.status === "folded" || s.status === "lost";
            const won = over && hand.result!.winners.includes(s.i);
            const held = s.looked && !over && !s.cards && !dead, at = held ? p.hand : p.felt;
            const pick = target ? () => act("compare", { target: s.i }) : undefined;
            const cls = `${hand.turn === s.i ? "turn" : ""} ${dead ? "dead" : ""} ${target ? "target" : ""} ${won ? "won" : ""}`;
            return (
              <div key={s.key} className={`seat side-${p.side} ${cls}`} style={{ "--ac": s.color } as CSSProperties}>
                <div className="s-box" style={{ left: p.seat.x, top: p.seat.y, width: p.seat.w, height: p.seat.h }}
                  role={target ? "button" : undefined} tabIndex={target ? 0 : undefined} aria-label={target ? `和${s.name}比牌` : undefined} onClick={pick} onKeyDown={pick && ((e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } })}>
                  <Bust avatar={s.avatar} name={s.name} />
                  {thinking && <span className="think" aria-label="思考中"><i /><i /><i />{hand.turn === s.i && <Seconds key={hand.seq} />}</span>}
                </div>
                <div className="plate" ref={(el) => { seatEls.current[s.i] = el; }} style={{ left: p.seat.x, top: p.seat.y + p.seat.h - l.ph }}>
                  <StateMark key={stateOf(s, won)} k={stateOf(s, won)} />
                  <span className="pl-t"><b>{s.name}</b><i><Num v={s.chips} /></i></span>
                  {hand.dealer === s.i && <i className="dealer">庄</i>}
                  {!over && !dead && lab && lab.type !== "look" && <span key={lab.id} className={`tag t-${lab.type}`}>{lab.text}</span>}
                </div>
                <div className={`s-cards ${held ? "held" : "flat"} ${s.cards ? "open" : ""} ${dead && !s.cards ? "muck" : ""}`} key={`c${hand.no}`}
                  style={{ left: at.x, top: at.y, "--r": `${p.felt.r}deg`, "--dx": `${l.pot.x + l.pot.w / 2 - at.x}px`, "--dy": `${l.pot.y + l.pot.h / 2 - at.y}px` } as CSSProperties}>
                  {[0, 1, 2].map((x) => <PlayingCard key={x} card={s.cards?.[x] ?? null} style={{ "--k": x, "--delay": `${(s.i + x * seats.length) * 70}ms`, "--flip": `${x * 130}ms` } as CSSProperties} />)}
                  {over && <span className={`tag ${won ? "t-win" : "t-show"}`}>{hand.result!.desc[s.i]}</span>}
                </div>
                {!over && !dead && <span className="s-bet" style={{ left: p.bet.x, top: p.bet.y }}><i className="chip"><b /></i>{s.bet}</span>}
                {bubbles[s.i] && (l.wide || !over) && <p key={bubbles[s.i]!.id} className={`bubble tail-${p.bubble.tail}`} style={{ left: p.bubble.x, top: p.bubble.y, width: p.bubble.w, height: p.bubble.h, "--at": `${p.bubble.at}px`, "--fs": `${sayFont(bubbles[s.i]!.text, p.bubble.w, l.font)}px` } as CSSProperties}><span>{bubbles[s.i]!.text}</span></p>}
              </div>
            );
          })}
        </>}
      </div>

      <section className={`dock ${myTurn ? "on" : ""} ${iWon ? "won" : ""}`}>
        <div className="me-row">
          <div className="me-id">
            <StateMark key={stateOf(me, iWon)} k={stateOf(me, iWon)} />
            <div><span className="me-name"><b>{me.name}</b>{hand.dealer === 0 && <i className="dealer">庄</i>}</span>
              <strong><Num v={me.chips} /></strong>
              <small>已下 {me.bet}</small></div>
          </div>
          <div className={`me-cards ${me.looked || over ? "up" : "flat"} ${me.status === "folded" || me.status === "lost" ? "dead" : ""}`} key={`m${hand.no}`} ref={(el) => { seatEls.current[0] = el; }}>
            {[0, 1, 2].map((x) => x === 2 && canPeel
              ? <Peel key="p" card={me.cards![2]!} onOpen={reveal} />
              : <PlayingCard key={x} rich card={me.cards?.[x] ?? null} className="lg" style={{ "--k": x, "--delay": `${x * seats.length * 70}ms`, "--flip": `${x * 160}ms` } as CSSProperties} />)}
          </div>
          <div className="me-hint">
            {me.cards && peeled ? <><b>{describe(me.cards)}</b>{!over && <span>单挑胜率 {Math.round(equity(me.cards) * 100)}%</span>}
              {over && <span className={hand.result!.delta[0]! >= 0 ? "up" : "down"}>{hand.result!.delta[0]! > 0 ? "+" : ""}{hand.result!.delta[0]}</span>}</>
              : canPeel ? <span>搓开看看</span> : me.status === "active" ? <span>闷牌下注半价</span> : null}
          </div>
        </div>

        <div className="acts">
          {closed ? <>
            <p className="wait">这桌已经散了</p>
            <button className="z-btn gold" onClick={() => leave(false)}>回大厅</button>
          </> : over ? (settled && <>
            <button className="z-btn line" onClick={() => setSheet("replay")}>复盘</button>
            <button className="z-btn gold wide" disabled={busy} onClick={next}>{me.chips < hand.ante ? `重新买入 ${view.startChips}` : "下一局"}</button>
          </>) : out ? <>
            <p className="wait">{me.status === "allin" ? "已全下，等开牌" : "这局你已离场"}</p>
            <button className="z-btn line" disabled={busy} onClick={fast}>直接看结果</button>
          </> : menu === "raise" && legal ? <>
            <RaiseBox legal={legal} ante={hand.ante} rate={me.looked ? 2 : 1} onCancel={() => setMenu(null)} onRaise={(to) => act("raise", { to })} />
          </> : menu === "compare" ? <>
            <p className="wait">点一位对手比牌，付 {legal?.callCost}</p>
            <button className="z-btn line slim" onClick={() => setMenu(null)}>取消</button>
          </> : <>
            <button className="z-btn dark" disabled={!myTurn} onClick={() => act("fold")}>弃牌</button>
            {!me.looked && <button className="z-btn line" disabled={!myTurn} onClick={() => act("look")}>看牌</button>}
            <button className="z-btn line" disabled={!myTurn || !legal?.compareTargets.length} onClick={() => {
              unlock(); sfx("tap");
              if (legal!.compareTargets.length === 1) void act("compare", { target: legal!.compareTargets[0]! }); else setMenu("compare");
            }}>比牌</button>
            {legal?.canAllin
              ? <button className="z-btn red two" disabled={!myTurn} onClick={() => act("allin")}><b>全下</b><small>{me.chips}</small></button>
              : <button className="z-btn red two" disabled={!myTurn} onClick={() => act("call")}><b>{me.looked ? "跟注" : "闷跟"}</b><small>{hand.unit * (me.looked ? 2 : 1)}</small></button>}
            <button className="z-btn gold" disabled={!myTurn || !legal?.raises.length} onClick={() => { unlock(); sfx("tap"); setMenu("raise"); }}>加注</button>
          </>}
        </div>
      </section>

      <div className="fx" ref={layer} aria-hidden><canvas ref={canvas} /></div>
      {versus && <VersusView v={versus} />}
      {banner && <div className={`banner b-${banner.tone}`} role="status"><i /><h2>{banner.title}</h2>{banner.sub && <p>{banner.sub}</p>}</div>}
      {toast && <p className="toast" role="status">{toast}</p>}

      {sheet === "replay" && <ReplaySheet view={view} onClose={() => setSheet(null)} />}
      {sheet === "rules" && <RulesSheet onClose={() => setSheet(null)} />}
      {sheet === "leave" && (
        <div className="zs-mask" onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
          <div className="zs ask" role="dialog" aria-label="离开牌桌">
            <h2>要离开牌桌吗</h2>
            <button className="z-btn gold" onClick={() => leave(false)}>先离开，留着这桌</button>
            <button className="z-btn dark" onClick={() => leave(true)}>散桌</button>
            <button className="z-btn line" onClick={() => setSheet(null)}>继续打</button>
          </div>
        </div>
      )}
    </div>
  );
}

// 想得久时显示已经想了几秒
function Seconds() {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  return n >= 3 ? <b className="num">{n}</b> : null;
}

// 加注：点快捷数额，或者自己填
function RaiseBox({ legal, ante, rate, onCancel, onRaise }: { legal: Legal; ante: number; rate: number; onCancel: () => void; onRaise: (to: number) => void }) {
  const { raises, raiseMin: min, raiseMax: max } = legal;
  const [v, setV] = useState(String(raises[0]?.to ?? min));
  const n = Number(v), ok = v !== "" && n >= min && n <= max;
  const quick = [...new Set([...raises.map((r) => r.to), max])];
  const bump = (d: number) => { sfx("tap"); setV(String(Math.min(max, Math.max(min, (n || min) + d)))); };
  return (
    <form className="raise" onSubmit={(e) => { e.preventDefault(); if (ok) onRaise(n); }}>
      <div className="rz-quick">{quick.map((q) => <button type="button" key={q} aria-label={`加到 ${q}`} aria-pressed={n === q} className={n === q ? "on" : ""} onClick={() => { sfx("tap"); setV(String(q)); }}>{q === max && !raises.some((r) => r.to === max) ? `最高 ${q}` : q}</button>)}</div>
      <div className="rz-row">
        <button type="button" className="z-btn line" onClick={onCancel}>取消</button>
        <div className={`rz-in ${ok ? "" : "bad"}`}>
          <button type="button" aria-label="减少" onClick={() => bump(-ante)}>−</button>
          <label><input aria-label="加注到" inputMode="numeric" autoComplete="off" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, "").slice(0, 7))} onFocus={(e) => e.target.select()} /><small>{min}～{max}</small></label>
          <button type="button" aria-label="增加" onClick={() => bump(ante)}>+</button>
        </div>
        <button className="z-btn gold two" disabled={!ok}><b>加注</b><small>付 {ok ? n * rate : "—"}</small></button>
      </div>
    </form>
  );
}

// 第三张牌可以拖着搓开，也可以点一下直接翻
function Peel({ card, onOpen }: { card: number; onOpen: () => void }) {
  const [d, setD] = useState({ x: 0, y: 0 });
  const from = useRef<{ x: number; y: number } | null>(null);
  const move = (e: React.PointerEvent) => { if (from.current) setD({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }); };
  const up = () => {
    if (!from.current) return;
    from.current = null;
    const far = Math.hypot(d.x, d.y);
    if (far < 6 || far > 52) onOpen(); else setD({ x: 0, y: 0 });
  };
  return (
    <button className="peel" aria-label="搓开最后一张" onPointerDown={(e) => { unlock(); e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setD({ x: 0, y: 0 }); }}
      onClick={(e) => { if (e.detail === 0) onOpen(); /* 键盘和读屏触发的点击 */ }}>
      <PlayingCard card={card} rich className="lg flat" />
      <span className="pc-back peel-top" style={{ transform: `translate(${d.x}px,${d.y}px) rotate(${d.x * 0.12}deg)`, transition: from.current ? "none" : undefined }} />
    </button>
  );
}

function VersusView({ v }: { v: Versus }) {
  const side = (s: SeatView, cls: string) => (
    <div className={`vs-side ${cls} ${v.stage ? (v.loser === s.i ? "lost" : "beat") : ""}`} style={{ "--ac": s.color } as CSSProperties}>
      <Bust avatar={s.avatar} name={s.name} /><b>{s.name}</b>
      <div>{[0, 1, 2].map((x) => <PlayingCard key={x} card={v.stage || s.i === 0 ? s.cards?.[x] ?? null : null} className="md" rich style={{ "--flip": `${x * 110}ms` } as CSSProperties} />)}</div>
      <span>{v.stage ? (v.loser === s.i ? "出局" : s.cards ? describe(s.cards) : "胜") : ""}</span>
    </div>
  );
  return <div className="versus" role="status" aria-label={`${v.a.name}和${v.b.name}比牌`}>{side(v.a, "l")}<strong>VS</strong>{side(v.b, "r")}</div>;
}
