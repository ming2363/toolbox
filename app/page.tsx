import { redirect } from "next/navigation";
import { getPageUser } from "@/lib/server/auth/current";
import { listApps } from "@/lib/server/apps";
import { usedTokensToday, userLimit } from "@/lib/server/ai/quota";
import { Shell } from "@/components/Shell";
import { HomeAsk } from "./HomeAsk";
import { AppWidget } from "./AppWidget";
import { beijingHour, greeting } from "@/lib/server/time";
import "./home.css";

type AppMeta = {
  badge: string;
  summary: string;
  cta: string;
  theme: "health" | "fate" | "mbti" | "horoscope" | "zjh" | "pmp" | "default";
  illus: string;
  shortcuts: Array<{ label: string; href?: string }>;
};

const APP_META: Record<string, AppMeta> = {
  health: {
    badge: "健康管理",
    summary: "拍照记餐食算热量、导入体重与体检数据，结合个人档案做 AI 健康问答。",
    cta: "进入健康小助手",
    theme: "health",
    illus: "/illus/entry-health.svg",
    shortcuts: [
      { label: "记一餐", href: "/health/meal" },
      { label: "数据导入", href: "/health/import" },
      { label: "健康问答", href: "/health/ask" },
    ],
  },
  fate: {
    badge: "命理分析",
    summary: "输入生辰生成八字排盘，提供白话命盘解读、性格画像与大运流年分析。",
    cta: "进入知命",
    theme: "fate",
    illus: "/illus/entry-fate.svg",
    shortcuts: [
      { label: "八字排盘" },
      { label: "AI 白话解读" },
      { label: "流年趋势" },
    ],
  },
  mbti: {
    badge: "人格测试",
    summary: "32 道公开量表题测出 MBTI 16 型人格，AI 生成专属解读与人格画像。",
    cta: "进入 MBTI 测试",
    theme: "mbti",
    illus: "/illus/entry-mbti.svg",
    shortcuts: [
      { label: "开始测试", href: "/mbti/test" },
      { label: "测试记录", href: "/mbti" },
    ],
  },
  horoscope: {
    badge: "星座运势",
    summary: "十二星座今日/本周/本月运势与走势曲线，围绕运势向 AI 追问。",
    cta: "进入星座运势",
    theme: "horoscope",
    illus: "/illus/entry-horoscope.svg",
    shortcuts: [{ label: "今日运势", href: "/horoscope" }],
  },
  zjh: {
    badge: "棋牌对战",
    summary: "八个性格各异的 AI 对手，会诈唬、会嘴硬，还会记住你的习惯。",
    cta: "上桌",
    theme: "zjh",
    illus: "/illus/entry-zjh.svg",
    shortcuts: [{ label: "开一桌", href: "/zjh" }],
  },
  pmp: {
    badge: "备考练题",
    summary: "章节练题、错题按时复习、仿真模考，看清强项和弱项。",
    cta: "开始练题",
    theme: "pmp",
    illus: "/illus/entry-pmp.svg",
    shortcuts: [
      { label: "练题", href: "/pmp/practice" },
      { label: "错题本", href: "/pmp/wrong" },
    ],
  },
  feedback: {
    badge: "共建想法",
    summary: "想要的新功能、用着不顺的地方，写在留言板让系统变得更好。",
    cta: "进入留言板",
    theme: "default",
    illus: "/illus/entry-feedback.svg",
    shortcuts: [{ label: "写留言", href: "/feedback" }],
  },
};

const arrow = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.5 8h9M8.5 4l4 4-4 4" />
  </svg>
);

export default async function HomePage() {
  const user = await getPageUser();
  if (!user) redirect("/login");
  const apps = await listApps({ forRole: user.role });
  const used = await usedTokensToday(user.id);
  const limit = await userLimit(user);
  const now = new Date();
  const hour = beijingHour(now);
  const date = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "long", day: "numeric", weekday: "short" }).format(now);
  const widgets = apps.filter((a) => a.enabled && a.widgetPath);
  const hasHealth = apps.some((a) => a.code === "health" && a.enabled);

  return (
    <Shell user={user} active="home" title={`${greeting(hour)}，${user.nickname}`} eyebrow={date} withRail>
      <div className="wrap content">
        <div className="stack">
          <section>
            <div className="sec-h"><h2>应用入口</h2></div>
            <div className="app-showcase">
              {apps.map((a) => {
                const meta: AppMeta = APP_META[a.code] ?? {
                  badge: "工具",
                  summary: a.description || "进入应用开始使用",
                  cta: `进入${a.name}`,
                  theme: "default",
                  illus: "/illus/entry-fate.svg",
                  shortcuts: [],
                };
                const ext = /^https?:\/\//.test(a.entryUrl) ? { target: "_blank", rel: "noopener noreferrer" } : {};
                if (!a.enabled) {
                  return (
                    <article key={a.code} className="app-card is-coming">
                      <img className="app-illus" src={meta.illus} alt="" />
                      <span className="app-badge">即将接入</span>
                      <h3>{a.name}</h3>
                      <p className="app-desc">{a.description || meta.summary}</p>
                    </article>
                  );
                }
                return (
                  <article key={a.code} className={`app-card theme-${meta.theme}`}>
                    <img className="app-illus" src={meta.illus} alt="" />
                    <a className="app-main" href={a.entryUrl} {...ext}>
                      <span className="app-badge">{meta.badge}</span>
                      <h3>{a.name}</h3>
                      <p className="app-desc">{meta.summary}</p>
                    </a>
                    {meta.shortcuts.length > 0 && (
                      <div className="app-chips">
                        {meta.shortcuts.map((s) =>
                          s.href ? (
                            <a key={s.label} className="app-chip is-link" href={s.href}>{s.label}</a>
                          ) : (
                            <a key={s.label} className="app-chip" href={a.entryUrl} {...ext}>{s.label}</a>
                          ),
                        )}
                      </div>
                    )}
                    <div className="app-foot">
                      <a className="app-cta" href={a.entryUrl} {...ext}>
                        <span>{meta.cta}</span>
                        {arrow}
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {widgets.map((a) => <AppWidget key={a.code} path={a.widgetPath!} />)}
          {hasHealth && <HomeAsk />}
        </div>

        <aside className="rail stack">
          <section>
            <div className="sec-h"><h2>今日 AI 用量</h2></div>
            <div className="group pad">
              <div className="quota-head num"><span className="used">{used.toLocaleString()}<small>Token</small></span>{limit != null && <span className="cap">上限 {limit.toLocaleString()}</span>}</div>
              <div className="bar"><i style={{ width: limit ? `${Math.min(100, (used / limit) * 100)}%` : 0, background: "var(--brand)" }} /></div>
            </div>
          </section>
          <section>
            <div className="sec-h"><h2>快捷导航</h2></div>
            <div className="group">
              {apps.filter((a) => a.enabled).map((a) => (
                <a key={a.code} className="row" href={a.entryUrl}>
                  <div className="body"><div className="title">{a.name}</div><div className="sub">{a.description}</div></div>
                  <span className="link">打开</span>
                </a>
              ))}
              {user.role === "admin" && (
                <a className="row" href="/admin/ai">
                  <div className="body"><div className="title">AI 网关配置</div><div className="sub">模型路由与联网开关</div></div>
                  <span className="link">管理</span>
                </a>
              )}
            </div>
          </section>
        </aside>
      </div>
    </Shell>
  );
}
