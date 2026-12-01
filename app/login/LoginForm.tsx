"use client";
import { useState } from "react";
import "./login.css";

export function LoginForm({ redirectTo }: { redirectTo: string }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(mode: "login" | "register", form: { username: string; password: string; nickname?: string }) {
    const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    if (res.ok) { location.href = redirectTo; return null; }
    const { code, retryAfterSec } = await res.json();
    const msg: Record<string, string> = {
      INVALID_CREDENTIALS: "用户名或密码不对",
      LOCKED: `尝试次数太多，${Math.ceil(retryAfterSec / 60)} 分钟后再试`,
      USERNAME_TAKEN: "这个用户名已被注册",
      INVALID_INPUT: "用户名为 3–20 位字母、数字或下划线，密码至少 8 位",
    };
    return msg[code] ?? "暂时无法登录";
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const username = String(fd.get("username") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    if (mode === "register" && password !== String(fd.get("password2") ?? "")) { setError("两次输入的密码不一致"); return; }
    setBusy(true); setError("");
    const msg = await submit(mode, { username, password, ...(mode === "register" ? { nickname: String(fd.get("nickname") ?? "").trim() } : {}) });
    if (msg) setError(msg);
    setBusy(false);
  }

  const isReg = mode === "register";
  return (
    <main className="login-shell">
      <section className="login-illus" aria-label="百宝箱插画">
        <div className="illus-caption">
          <span className="brand-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2" /><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2" /><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2" /><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2" /></svg></span>
          <span>百宝箱</span>
        </div>
        <img className="illus-img" src="/illus/login.svg" alt="百宝箱" />
      </section>
      <section className="login-panel">
        <div className="login-card">
          <div className="card-head">
            <div className="brand-sub">
              <span className="brand-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2" /><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2" /><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2" /><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2" /></svg></span>
              <span>百宝箱</span>
            </div>
            <h1>{isReg ? "注册账号" : "欢迎登录"}</h1>
          </div>
          <form className="stack login-form" onSubmit={onSubmit}>
            <div className="group">
              <div className="field">
                <label htmlFor="fUser">用户名</label>
                <input id="fUser" name="username" type="text" placeholder="3-20 位字母或数字" autoComplete="username" />
              </div>
              <div className={`field${isReg ? "" : " hidden"}`}>
                <label htmlFor="fNick">昵称</label>
                <input id="fNick" name="nickname" type="text" placeholder="你的称呼" autoComplete="nickname" />
              </div>
              <div className="field">
                <label htmlFor="fPass">密码</label>
                <input id="fPass" name="password" type="password" placeholder="至少 8 位" autoComplete="current-password" />
              </div>
              <div className={`field${isReg ? "" : " hidden"}`}>
                <label htmlFor="fPass2">确认密码</label>
                <input id="fPass2" name="password2" type="password" placeholder="再次输入密码" autoComplete="new-password" />
              </div>
            </div>
            <div className="form-error">{error}</div>
            <button type="submit" className="btn btn-fill btn-block" disabled={busy}>{isReg ? "注册" : "登录"}</button>
          </form>
          <div className="switch-mode">
            <span>{isReg ? "已有账号？" : "还没有账号？"}</span><button type="button" onClick={() => { setMode(isReg ? "login" : "register"); setError(""); }}>{isReg ? "立即登录" : "立即注册"}</button>
          </div>
        </div>
      </section>
    </main>
  );
}
