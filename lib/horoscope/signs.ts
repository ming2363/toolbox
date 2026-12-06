// 十二星座基础档案：日期区间为天文常识，性格描述为通行星座文化内容；服务端与客户端共用
export type Sign = {
  slug: string; name: string; glyph: string; range: string;
  from: [number, number]; to: [number, number];
  element: string; planet: string; match: string; keys: string[]; traits: string;
};

export const SIGNS: Sign[] = [
  { slug: "aries", name: "白羊座", glyph: "♈", range: "3.21 – 4.19", from: [3, 21], to: [4, 19], element: "火象", planet: "火星", match: "狮子座", keys: ["行动派", "直率", "好胜"], traits: "白羊座是黄道第一宫，像春天一样带着冲劲。想到就做、不爱绕弯子，竞争越激烈越兴奋；缺点是耐心有限，容易三分钟热度，说话太直偶尔伤人。" },
  { slug: "taurus", name: "金牛座", glyph: "♉", range: "4.20 – 5.20", from: [4, 20], to: [5, 20], element: "土象", planet: "金星", match: "处女座", keys: ["踏实", "审美", "固执"], traits: "金牛座重视安全感与感官享受，做事慢热但极有耐力，认定的事很难被说服。对美食、音乐和质感有天生的鉴赏力；缺点是抗拒变化，有时过于固执。" },
  { slug: "gemini", name: "双子座", glyph: "♊", range: "5.21 – 6.21", from: [5, 21], to: [6, 21], element: "风象", planet: "水星", match: "天秤座", keys: ["好奇", "善谈", "多变"], traits: "双子座由水星守护，思维快、兴趣广，擅长收集信息与表达，是人群里的气氛担当。一体两面让他们灵活也让人捉摸不定；缺点是注意力分散，难以长期深耕一件事。" },
  { slug: "cancer", name: "巨蟹座", glyph: "♋", range: "6.22 – 7.22", from: [6, 22], to: [7, 22], element: "水象", planet: "月亮", match: "天蝎座", keys: ["顾家", "敏感", "念旧"], traits: "巨蟹座由月亮守护，情感细腻、记忆力好，对家人和朋友有强烈的保护欲。外壳坚硬内心柔软，受伤后习惯缩回壳里；缺点是情绪化，容易想太多。" },
  { slug: "leo", name: "狮子座", glyph: "♌", range: "7.23 – 8.22", from: [7, 23], to: [8, 22], element: "火象", planet: "太阳", match: "射手座", keys: ["自信", "慷慨", "领导力"], traits: "狮子座由太阳守护，天生自带气场，喜欢被看见也乐于照亮别人。慷慨、有担当，关键时刻靠得住；缺点是爱面子，有时听不进反对意见。" },
  { slug: "virgo", name: "处女座", glyph: "♍", range: "8.23 – 9.22", from: [8, 23], to: [9, 22], element: "土象", planet: "水星", match: "摩羯座", keys: ["严谨", "务实", "完美主义"], traits: "处女座对细节有近乎本能的敏感，做事讲方法、重效率，是团队里最可靠的质检员。对自己和别人都要求高；缺点是容易焦虑，挑剔起来让人压力山大。" },
  { slug: "libra", name: "天秤座", glyph: "♎", range: "9.23 – 10.23", from: [9, 23], to: [10, 23], element: "风象", planet: "金星", match: "水瓶座", keys: ["优雅", "公正", "纠结"], traits: "天秤座追求平衡与美感，擅长换位思考，是天生的协调者。待人温和、审美在线；缺点是选择困难，为了不得罪人常常委屈自己。" },
  { slug: "scorpio", name: "天蝎座", glyph: "♏", range: "10.24 – 11.22", from: [10, 24], to: [11, 22], element: "水象", planet: "冥王星", match: "巨蟹座", keys: ["专注", "洞察", "爱恨分明"], traits: "天蝎座情感浓度极高，要么全情投入要么彻底抽离。洞察力强，能一眼看穿场面话；缺点是防备心重，记仇，信任一旦破裂很难修复。" },
  { slug: "sagittarius", name: "射手座", glyph: "♐", range: "11.23 – 12.21", from: [11, 23], to: [12, 21], element: "火象", planet: "木星", match: "白羊座", keys: ["乐观", "自由", "坦率"], traits: "射手座由木星守护，天生乐观、热爱远方，讨厌被束缚。说话直来直去，运气常常不错；缺点是承诺随口就来，细节和耐心是短板。" },
  { slug: "capricorn", name: "摩羯座", glyph: "♑", range: "12.22 – 1.19", from: [12, 22], to: [1, 19], element: "土象", planet: "土星", match: "金牛座", keys: ["自律", "野心", "沉稳"], traits: "摩羯座是长期主义者，目标感强、能吃苦，相信一步步积累的力量。外冷内热，责任感重；缺点是过于严肃，习惯把压力一个人扛。" },
  { slug: "aquarius", name: "水瓶座", glyph: "♒", range: "1.20 – 2.18", from: [1, 20], to: [2, 18], element: "风象", planet: "天王星", match: "双子座", keys: ["独立", "前卫", "理性"], traits: "水瓶座脑子里总装着别人没想过的点子，重视精神自由与平等，对人友善但保持距离。理性起来近乎冷淡；缺点是忽冷忽热，让人猜不透。" },
  { slug: "pisces", name: "双鱼座", glyph: "♓", range: "2.19 – 3.20", from: [2, 19], to: [3, 20], element: "水象", planet: "海王星", match: "巨蟹座", keys: ["浪漫", "共情", "想象力"], traits: "双鱼座是黄道最后一宫，集齐了前面十一宫的复杂。共情力极强，艺术感受力好，愿意为别人付出；缺点是边界感弱，容易逃避现实。" },
];

export const SIGN_SLUGS = SIGNS.map((s) => s.slug);
export const signBySlug = (slug: string) => SIGNS.find((s) => s.slug === slug) ?? null;
export const signByName = (name: string) => SIGNS.find((s) => s.name === name) ?? null;

// 按生日判定星座（摩羯座跨年）
export function signByBirthday(month: number, day: number): Sign | null {
  for (const s of SIGNS) {
    const [fm, fd] = s.from, [tm, td] = s.to;
    const afterStart = month > fm || (month === fm && day >= fd);
    const beforeEnd = month < tm || (month === tm && day <= td);
    const ok = fm <= tm ? afterStart && beforeEnd : afterStart || beforeEnd;
    if (ok) return s;
  }
  return null;
}

export const PERIODS = ["today", "tomorrow", "week", "month", "year"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_NAMES: Record<Period, string> = { today: "今日", tomorrow: "明日", week: "本周", month: "本月", year: "今年" };
