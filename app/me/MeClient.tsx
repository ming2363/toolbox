"use client";
import { useEffect, useState } from "react";
import type { UserRow } from "@/lib/server/users";
import { Sheet } from "@/components/Sheet";
import { PURPOSE_LABEL } from "@/lib/purposes";
import "./me.css";

const chev = <svg className="chev" viewBox="0 0 7 12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M1 1l5 5-5 5" /></svg>;

// 标记移植自 prototype/v2/me.html：头像 + 昵称 + 账号分组 + 今日调用明细 + 会话分组
export function MeClient({ user: initial }: { user: UserRow }) {
  const [user, setUser] = useState(initial);
  const [sheet, setSheet] = useState<"" | "nick" | "pwd" | "logoutAll">("");
  const [nick, setNick] = useState(initial.nickname);
  const [pwd, setPwd] = useState({ old: "", next: "", confirm: "" });
  const [err, setErr] = useState("");
  const [usage, setUsage] = useState<{ usedTokens: number; limit: number | null; calls: Array<{ app: string; purpose: string; count: number; tokens: number }> } | null>(null);

  useEffect(() => {
    fetch("/api/me").then((r) => (r.ok ? r.json() : null)).then((b) => b && setUsage({ ...b.usage, calls: b.calls ?? [] })).catch(() => {});
  }, []);

  async function saveNick() {
    const v = nick.trim();
    if (!v) return;
    const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ nickname: v }) });
    if (!r.ok) return;
    setUser((await r.json()).user);
    setSheet("");
  }

  async function savePwd() {
    if (pwd.next.length < 8) { setErr("新密码至少 8 位"); return; }
    if (pwd.next !== pwd.confirm) { setErr("两次输入的新密码不一致"); return; }
    const r = await fetch("/api/me/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ oldPassword: pwd.old, newPassword: pwd.next }) });
    if (!r.ok) { const { code } = await r.json(); setErr(code === "WRONG_PASSWORD" ? "原密码不对" : "修改失败"); return; }
    location.href = "/login";
  }

  async function logout(all: boolean) {
    await fetch(all ? "/api/auth/logout-all" : "/api/auth/logout", { method: "POST" });
    localStorage.removeItem("tb_token");
    location.href = "/login";
  }

  return (
    <div className="wrap stack">
      <section className="group">
        <div className="profile-card">
          <div className="avatar">{user.nickname.charAt(0)}</div>
          <div className="profile-meta"><h2>{user.nickname}</h2><div className="uname">@{user.username} · {user.role === "admin" ? "管理员" : "普通用户"}</div></div>
        </div>
      </section>
      <section>
        <div className="sec-h"><h2>账号与额度</h2></div>
        <div className="group">
          <button type="button" className="row" onClick={() => setSheet("nick")}><div className="body"><div className="title">修改昵称</div></div><span className="val">{user.nickname}</span>{chev}</button>
          <button type="button" className="row" onClick={() => { setErr(""); setPwd({ old: "", next: "", confirm: "" }); setSheet("pwd"); }}><div className="body"><div className="title">修改密码</div></div><span className="val">已设置</span>{chev}</button>
          <div className="quota-row">
            <div className="quota-top"><span className="title">今日 AI 用量</span><span className="val num">{usage ? `${usage.usedTokens.toLocaleString()} / ${usage.limit == null ? "不限" : usage.limit.toLocaleString()} Token` : ""}</span></div>
            <div className="bar"><i style={{ width: usage?.limit ? `${Math.min(100, (usage.usedTokens / usage.limit) * 100)}%` : 0, background: "var(--brand)" }} /></div>
          </div>
        </div>
      </section>
      {usage && (
        <section>
          <div className="sec-h"><h2>今日调用明细</h2><span className="meta num">共 {usage.calls.reduce((s, c) => s + c.count, 0)} 次</span></div>
          <div className="group">
            {usage.calls.length === 0 ? (
              <div className="row"><div className="body"><div className="sub">今天还没有调用</div></div></div>
            ) : usage.calls.map((c, i) => (
              <div key={i} className="row"><div className="body"><div className="title">{PURPOSE_LABEL[c.purpose] ?? c.purpose}</div><div className="sub">{c.app} · {c.count} 次</div></div><span className="val num">{c.tokens.toLocaleString()} Token</span></div>
            ))}
          </div>
        </section>
      )}
      <section>
        <div className="sec-h"><h2>会话</h2></div>
        <div className="group">
          <button type="button" className="row danger" onClick={() => logout(false)}><div className="body"><div className="title">退出当前设备</div></div></button>
          <button type="button" className="row danger" onClick={() => setSheet("logoutAll")}><div className="body"><div className="title">退出所有设备</div></div></button>
        </div>
      </section>

      <Sheet open={sheet === "nick"} onClose={() => setSheet("")} title="修改昵称" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={saveNick}>保存</button>}>
        <div className="group"><div className="field"><label htmlFor="nickInput">昵称</label><input id="nickInput" type="text" value={nick} onChange={(e) => setNick(e.target.value)} placeholder="输入昵称" /></div></div>
      </Sheet>
      <Sheet open={sheet === "pwd"} onClose={() => setSheet("")} title="修改密码" right={<button type="button" className="text-btn" style={{ fontWeight: 600 }} onClick={savePwd}>保存</button>}>
        <div className="group">
          <div className="field"><label htmlFor="oldPwd">原密码</label><input id="oldPwd" type="password" value={pwd.old} onChange={(e) => setPwd({ ...pwd, old: e.target.value })} placeholder="输入原密码" /></div>
          <div className="field"><label htmlFor="newPwd">新密码</label><input id="newPwd" type="password" value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} placeholder="至少 8 位" /></div>
          <div className="field"><label htmlFor="confirmPwd">确认</label><input id="confirmPwd" type="password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} placeholder="再次输入新密码" /></div>
        </div>
        {err && <div className="sheet-error">{err}</div>}
      </Sheet>
      <Sheet open={sheet === "logoutAll"} onClose={() => setSheet("")} title="退出所有设备" left={<span />}>
        <div className="confirm-actions"><button type="button" className="btn btn-danger btn-block" onClick={() => logout(true)}>退出所有设备</button></div>
      </Sheet>
    </div>
  );
}
