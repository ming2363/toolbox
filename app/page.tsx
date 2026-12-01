import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { listApps } from "@/lib/server/apps";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { Shell } from "@/components/Shell";
import { HomeAsk } from "./HomeAsk";
import { AppWidget } from "./AppWidget";
import { beijingHour, greeting } from "@/lib/server/time";
import "./home.css";

export default async function HomePage() {
  const user = await getPageUser();
  if (!user) redirect("/login");
  const apps = await listApps({ forRole: user.role });
  const used = await usedTokensToday(user.id);
  const limit = await userLimit(user);
  const now = new Date();
  const hour = beijingHour(now);
  const date = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "long", day: "numeric", weekday: "short" }).format(now);
  // 首页给每个配了卡片接口的应用留一张摘要卡
  const widgets = apps.filter((a) => a.enabled && a.widgetPath);
  return (
    <Shell user={user} active="home" title={`${greeting(hour)}，${user.nickname}`} eyebrow={date} withRail>
      {/* 以下结构从 prototype/v2/index.html 的 .content 部分移植：hero 提问区、应用、今日摘要；右栏 AI 用量 */}
      <div className="wrap content">
        <div className="stack">
          <HomeAsk />
          <section>
            <div className="sec-h"><h2>应用</h2></div>
            <div className="entry-grid">
              {apps.map((a) => a.enabled ? (
                <a key={a.code} className="entry-card" href={a.entryUrl} {...(/^https?:\/\//.test(a.entryUrl) ? { target: "_blank", rel: "noopener noreferrer" } : {})}><img src={`/illus/entry-${a.code === "health" ? "health" : "fate"}.svg`} alt="" /><b>{a.name}</b><span>{a.description}</span></a>
              ) : (
                <div key={a.code} className="entry-card is-coming"><img src="/illus/entry-fate.svg" alt="" /><b>{a.name}</b><span>即将接入</span></div>
              ))}
            </div>
          </section>
          {widgets.map((a) => <AppWidget key={a.code} path={a.widgetPath!} />)}
        </div>
        <aside className="rail stack">
          <section>
            <div className="sec-h"><h2>今日 AI 用量</h2></div>
            <div className="group pad">
              <div className="quota-head num"><span className="used">{used.toLocaleString()}<small>Token</small></span>{limit != null && <span className="cap">上限 {limit.toLocaleString()}</span>}</div>
              <div className="bar"><i style={{ width: limit ? `${Math.min(100, (used / limit) * 100)}%` : 0, background: "var(--brand)" }} /></div>
            </div>
          </section>
        </aside>
      </div>
    </Shell>
  );
}
