"use client";
import { useState } from "react";
import { makeCard as c } from "@/lib/zjh/cards";
import type { GameView } from "@/lib/zjh/view";
import type { LogEntry } from "@/lib/zjh/engine";
import { api, type CharacterCard, type Setup } from "./api";
import { Avatar, PlayingCard, Sheet } from "./parts";

const RANKS: [string, number[]][] = [
  ["豹子", [c(14, 0), c(14, 1), c(14, 2)]], ["同花顺", [c(9, 1), c(10, 1), c(11, 1)]], ["顺子", [c(7, 0), c(8, 3), c(9, 2)]],
  ["同花", [c(13, 0), c(8, 0), c(4, 0)]], ["对子", [c(12, 1), c(12, 2), c(6, 0)]], ["单张", [c(14, 3), c(10, 0), c(5, 2)]],
];
export function RulesSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="玩法规则" onClose={onClose}>
      <h3>牌型，从大到小</h3>
      <ul className="ru-ranks">{RANKS.map(([n, cs]) => <li key={n}><b>{n}</b><span>{cs.map((x) => <PlayingCard key={x} card={x} className="xs" />)}</span></li>)}</ul>
      <p>牌型相同比最大的那张。不同花色的 2、3、5 能吃掉豹子，遇到别的牌都算单张。</p>
      <h3>怎么下注</h3>
      <ul className="ru-list">
        <li><b>闷牌</b>没看牌就下注，只付一半的钱。</li>
        <li><b>看牌</b>看完再下注，跟注和加注都付双倍。</li>
        <li><b>加注</b>把单注抬高，数额可以自己填，最高到底注的 100 倍，后面的人都得跟上。</li>
        <li><b>比牌</b>第 2 轮起，付一次跟注的钱，和一个人单独比，输的出局。牌一样大时，发起的人输。</li>
        <li><b>全下</b>筹码不够跟注时可以全下，只争夺自己够得着的那部分底池。</li>
        <li><b>开牌</b>打满封顶轮数，剩下的人一起亮牌。</li>
      </ul>
    </Sheet>
  );
}

const ACT: Record<LogEntry["type"], string> = { ante: "底注", look: "看牌", fold: "弃牌", call: "跟注", raise: "加注", compare: "比牌", allin: "全下", showdown: "开牌" };
export function actionText(e: LogEntry, name = (i: number) => String(i)): string {
  if (e.type === "raise") return `${e.blind ? "闷" : ""}加到 ${e.unit}`;
  if (e.type === "call") return `${e.blind ? "闷跟" : "跟注"} ${e.cost}`;
  if (e.type === "compare") return `找${name(e.target!)}比牌`;
  if (e.type === "allin") return `全下 ${e.cost}`;
  return ACT[e.type];
}

export function ReplaySheet({ view, onClose }: { view: GameView; onClose: () => void }) {
  const { seats, hand } = view;
  const name = (i: number) => (i === 0 ? "你" : seats[i]!.name);
  const over = !!hand.result;
  return (
    <Sheet title={over ? `第 ${hand.no} 局复盘` : `第 ${hand.no} 局经过`} onClose={onClose} wide>
      {over && (
        <ul className="rp-hands">
          {seats.map((s) => {
            const d = hand.result!.delta[s.i]!;
            return (
              <li key={s.i} className={hand.result!.winners.includes(s.i) ? "win" : ""}>
                <Avatar avatar={s.avatar} name={s.name} color={s.color} /><b>{name(s.i)}</b>
                <span className="rp-cards">{s.cards!.map((x) => <PlayingCard key={x} card={x} className="xs" />)}</span>
                <span>{hand.result!.desc[s.i]}</span><i className={d >= 0 ? "up" : "down"}>{d > 0 ? "+" : ""}{d}</i>
              </li>
            );
          })}
        </ul>
      )}
      <ol className="rp-log">
        {hand.log.map((e, k) => {
          const s = seats[e.seat]!;
          const newRound = e.round !== hand.log[k - 1]?.round;
          return (
            <li key={e.seq} className={e.seat === 0 ? "me" : ""}>
              {newRound && <h3>第 {e.round} 轮</h3>}
              {e.type === "showdown" ? <p className="rp-line">全体亮牌</p> : (
                <div className="rp-row">
                  <Avatar avatar={s.avatar} name={s.name} color={s.color} />
                  <div>
                    <p className="rp-line"><b>{name(e.seat)}</b>{actionText(e, name)}{e.type === "compare" && <span>，{name(e.loser!)}出局</span>}</p>
                    {e.say && <p className="rp-say">{e.say}</p>}
                    {e.think && <p className="rp-think">{e.think}</p>}
                    {e.model && <small>{e.model} · {((e.ms ?? 0) / 1000).toFixed(1)} 秒</small>}
                    {e.rescue && <small>没等到模型回答，按牌力自动出牌</small>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {!hand.log.length && <li><p className="rp-line">还没有人行动</p></li>}
      </ol>
    </Sheet>
  );
}

const AVATARS = ["darouhe", "dizhu", "xiaobaizi", "emoge", "taomei", "hemu", "haiying", "xiaohei"];
const BLANK: CharacterCard = { id: 0, code: "", name: "", tagline: "", persona: "", tips: "", model: "", avatar: "xiaohei", color: "#E9C27A", enabled: true };
export function CharactersSheet({ setup, onClose, onSaved }: { setup: Setup; onClose: () => void; onSaved: (c: CharacterCard[]) => void }) {
  const [edit, setEdit] = useState<CharacterCard | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const models = [...new Set(setup.models.map((m) => m.model))];
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setBusy(true); setMsg("");
    try {
      const { id, name, tagline, persona, tips, model, avatar, color, enabled } = edit;
      const r = await api<{ characters: CharacterCard[] }>("/characters", { ...(id ? { id } : {}), name, tagline, persona, tips, model, avatar, color, enabled });
      onSaved(r.characters); setEdit(null);
    } catch (x) { setMsg((x as Error).message); }
    setBusy(false);
  };
  if (!edit) return (
    <Sheet title="角色设置" onClose={onClose} wide>
      <ul className="ch-list">
        {setup.characters.map((x) => (
          <li key={x.id} className={x.enabled ? "" : "off"}><button onClick={() => setEdit(x)}><Avatar avatar={x.avatar} name={x.name} color={x.color} /><span><b>{x.name}</b><small>{x.model}{x.enabled ? "" : " · 已停用"}</small></span></button></li>
        ))}
      </ul>
      <button className="z-btn line" onClick={() => setEdit({ ...BLANK, model: models[0] ?? "" })}>新建角色</button>
    </Sheet>
  );
  const up = (x: Partial<CharacterCard>) => setEdit({ ...edit, ...x });
  return (
    <Sheet title={edit.id ? edit.name : "新建角色"} onClose={() => setEdit(null)} wide>
      <form className="ch-form" onSubmit={save}>
        <div className="ch-avs">{AVATARS.map((a) => <button type="button" key={a} aria-label={`头像 ${a}`} aria-pressed={edit.avatar === a} className={edit.avatar === a ? "on" : ""} onClick={() => up({ avatar: a })}><Avatar avatar={a} name="" color={edit.color} /></button>)}</div>
        <div className="ch-two">
          <label>名字<input required maxLength={12} value={edit.name} onChange={(e) => up({ name: e.target.value })} /></label>
          <label>代表色<input type="color" value={edit.color} onChange={(e) => up({ color: e.target.value })} /></label>
        </div>
        <label>口头禅<input maxLength={24} value={edit.tagline} onChange={(e) => up({ tagline: e.target.value })} /></label>
        <label>大模型<select value={edit.model} onChange={(e) => up({ model: e.target.value })}>{[...new Set([...models, edit.model])].filter(Boolean).map((m) => <option key={m}>{m}</option>)}</select></label>
        <label>性格<textarea required rows={3} maxLength={500} value={edit.persona} onChange={(e) => up({ persona: e.target.value })} /></label>
        <label>打牌技巧<textarea rows={5} maxLength={800} value={edit.tips} onChange={(e) => up({ tips: e.target.value })} /></label>
        <label className="ch-sw"><input type="checkbox" checked={edit.enabled} onChange={(e) => up({ enabled: e.target.checked })} />可以上桌</label>
        {msg && <p className="lb-err" role="alert">{msg}</p>}
        <button className="z-btn gold" disabled={busy}>保存</button>
      </form>
    </Sheet>
  );
}

