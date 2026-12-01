// 端到端冒烟：注册 → 登录 → touch → 内部会话校验 →（可选）经网关调用文字模型
// 用法：TOOLBOX_APP_SECRET=xxx node scripts/smoke.mjs [--ai]
const base = process.env.TOOLBOX_URL ?? "http://localhost:3000";
const secret = process.env.TOOLBOX_APP_SECRET;
if (!secret) { console.error("缺少 TOOLBOX_APP_SECRET"); process.exit(1); }
const username = `smoke${Date.now() % 100000}`;
const r1 = await fetch(`${base}/api/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password: "smokepass1", nickname: "冒烟" }) });
if (r1.status !== 201) throw new Error(`注册失败 ${r1.status}`);
const token = /tb_session=([^;]+)/.exec(r1.headers.get("set-cookie"))[1];
const v = await fetch(`${base}/api/internal/auth/verify`, { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret }, body: JSON.stringify({ sessionToken: decodeURIComponent(token) }) });
const me = await v.json();
if (me.username !== username) throw new Error("会话校验失败");
console.log("会话校验通过", me);
if (process.argv.includes("--ai")) {
  const c = await fetch(`${base}/api/internal/ai/chat`, { method: "POST", headers: { "content-type": "application/json", "x-app-code": "health", "x-app-secret": secret }, body: JSON.stringify({ userId: me.userId, purpose: "text", messages: [{ role: "user", content: "用一句话说你好" }] }) });
  console.log("文字模型", c.status, await c.json());
}
const h = await fetch(`${base}/health`, { headers: { cookie: `tb_session=${token}` }, redirect: "manual" });
console.log("转发到健康小助手", h.status);
