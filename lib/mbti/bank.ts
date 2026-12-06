// MBTI 16 型题库与计分（服务端与客户端共用）
// 题目来源：Open Extended Jungian Type Scales 1.2（OEJTS 1.2, Eric Jorgenson / Open Psychometrics）
// https://openpsychometrics.org/tests/OJTS/ 许可 CC BY-NC-SA 4.0
// 中文人工翻译与归一化题序来自开源项目 openjung/core（代码 MIT，题目数据 CC BY-NC-SA 4.0）
// 计分：每维 8 题答案（1-5）直接求和，范围 8-40，>24 取右极，否则取左极

export type Dim = "EI" | "SN" | "TF" | "JP";
export type Question = { id: number; dim: Dim; title: string; left: string; right: string };

export const QUESTIONS: Question[] = [
  { id: 1, dim: "JP", title: "你如何记录任务？", left: "制定清单", right: "依靠记忆" },
  { id: 2, dim: "TF", title: "你如何看待新信息？", left: "愿意相信", right: "持怀疑态度" },
  { id: 3, dim: "EI", title: "你对独处有什么感受？", left: "独处时感到无聊", right: "需要独处时间" },
  { id: 4, dim: "SN", title: "你如何看待现状？", left: "接受事物的本来面目", right: "对现状不满足" },
  { id: 5, dim: "JP", title: "你如何整理空间？", left: "保持房间整洁", right: "随手放置东西" },
  { id: 6, dim: "TF", title: "你如何看待逻辑思维？", left: "认为“像机器人”是侮辱", right: "追求机械般的思维" },
  { id: 7, dim: "EI", title: "你的能量状态如何？", left: "精力充沛", right: "平静温和" },
  { id: 8, dim: "SN", title: "你喜欢什么类型的考试？", left: "喜欢选择题", right: "喜欢论述题" },
  { id: 9, dim: "JP", title: "你如何形容自己的生活方式？", left: "有条理", right: "随性混乱" },
  { id: 10, dim: "TF", title: "你如何应对批评？", left: "容易受伤", right: "脸皮厚" },
  { id: 11, dim: "EI", title: "你在什么环境下工作最好？", left: "在团队中表现最佳", right: "独自工作表现最佳" },
  { id: 12, dim: "SN", title: "你的时间焦点在哪里？", left: "关注过去", right: "关注未来" },
  { id: 13, dim: "JP", title: "你何时制定计划？", left: "提前规划", right: "最后一刻才计划" },
  { id: 14, dim: "TF", title: "你希望从他人那里得到什么？", left: "渴望他人的爱", right: "渴望他人的尊重" },
  { id: 15, dim: "EI", title: "聚会让你感觉如何？", left: "因聚会而兴奋", right: "因聚会而疲惫" },
  { id: 16, dim: "SN", title: "在群体中，你倾向于……", left: "融入群体", right: "与众不同" },
  { id: 17, dim: "JP", title: "你如何做决定？", left: "做出承诺", right: "保留选择" },
  { id: 18, dim: "TF", title: "你想擅长什么？", left: "想擅长帮助他人", right: "想擅长修理事物" },
  { id: 19, dim: "EI", title: "在交谈中，你更倾向于……", left: "话比较多", right: "更善于倾听" },
  { id: 20, dim: "SN", title: "讲故事时，你会……", left: "描述发生了什么", right: "描述这意味着什么" },
  { id: 21, dim: "JP", title: "你何时完成任务？", left: "立即完成工作", right: "拖延" },
  { id: 22, dim: "TF", title: "你如何做决定？", left: "跟随内心", right: "跟随理性" },
  { id: 23, dim: "EI", title: "周末你更喜欢做什么？", left: "喜欢外出活动", right: "喜欢待在家里" },
  { id: 24, dim: "SN", title: "学习新事物时，你想要什么？", left: "想要细节", right: "想要大局观" },
  { id: 25, dim: "JP", title: "你如何应对新情况？", left: "提前准备", right: "即兴发挥" },
  { id: 26, dim: "TF", title: "道德的基础是什么？", left: "道德基于同情", right: "道德基于正义" },
  { id: 27, dim: "EI", title: "你的自然音量如何？", left: "自然而然大声说话", right: "很难大声喊叫" },
  { id: 28, dim: "SN", title: "你如何获取知识？", left: "经验主义", right: "理论主义" },
  { id: 29, dim: "JP", title: "什么更能驱动你？", left: "努力工作", right: "尽情玩乐" },
  { id: 30, dim: "TF", title: "你如何看待情感？", left: "重视情感", right: "对情感感到不自在" },
  { id: 31, dim: "EI", title: "你对成为焦点有什么感受？", left: "喜欢表演", right: "避免公开演讲" },
  { id: 32, dim: "SN", title: "什么问题最让你感兴趣？", left: "想知道“谁/什么/何时”", right: "想知道“为什么”" },
];

// 维度元信息：左极字母对应低分，右极字母对应高分（TF 维度左=F 右=T）
export const DIMENSIONS: Array<{ dim: Dim; left: { letter: string; label: string }; right: { letter: string; label: string }; topic: string }> = [
  { dim: "EI", left: { letter: "E", label: "外向" }, right: { letter: "I", label: "内向" }, topic: "能量来源" },
  { dim: "SN", left: { letter: "S", label: "实感" }, right: { letter: "N", label: "直觉" }, topic: "认知方式" },
  { dim: "TF", left: { letter: "F", label: "情感" }, right: { letter: "T", label: "思考" }, topic: "决策方式" },
  { dim: "JP", left: { letter: "J", label: "判断" }, right: { letter: "P", label: "感知" }, topic: "生活态度" },
];

export const DIM_IDS: Record<Dim, number[]> = {
  EI: [3, 7, 11, 15, 19, 23, 27, 31],
  SN: [4, 8, 12, 16, 20, 24, 28, 32],
  TF: [2, 6, 10, 14, 18, 22, 26, 30],
  JP: [1, 5, 9, 13, 17, 21, 25, 29],
};

export type Scores = Record<Dim, number>;
export type DimResult = { dim: Dim; score: number; letter: string; label: string; pct: number; right: boolean };

// answers 按题号 1-32 顺序排列，每题 1-5 分
export function scoreAnswers(answers: number[]): { type: string; scores: Scores; dims: DimResult[] } {
  const byId = new Map(QUESTIONS.map((q, i) => [q.id, answers[i]!]));
  const scores = {} as Scores;
  const dims: DimResult[] = DIMENSIONS.map((d) => {
    const sum = DIM_IDS[d.dim].reduce((s, id) => s + byId.get(id)!, 0);
    scores[d.dim] = sum;
    const right = sum > 24;
    const pole = right ? d.right : d.left;
    const pct = Math.round(((right ? sum - 24 : 24 - sum) / 16) * 100);
    return { dim: d.dim, score: sum, letter: pole.letter, label: pole.label, pct, right };
  });
  return { type: dims.map((d) => d.letter).join(""), scores, dims };
}

export type TypeMeta = { name: string; brief: string; keywords: string[]; art: string };

// ===== 64 型附加维度（A/O 果断性、H/C 待人接物）=====
// 题目来源：IPIP Big-Five Factor Markers（Lewis Goldberg, ipip.ori.org，公有领域），中文为本应用人工翻译。
// A/O 取自情绪稳定性（Emotional Stability）分量表，H/C 取自宜人性（Agreeableness）分量表；
// 维度映射为本应用设计，非才储 APESK 等官方 64 型计分。
export type ExtDim = "AO" | "HC";
// keyed=1：同意（高分）计向右极；keyed=-1：反向计分（6-答案）
export type ExtQuestion = { id: number; dim: ExtDim; title: string; keyed: 1 | -1 };

export const EXT_QUESTIONS: ExtQuestion[] = [
  { id: 33, dim: "AO", title: "我大部分时间都很放松。", keyed: -1 },
  { id: 34, dim: "HC", title: "我对他人充满兴趣。", keyed: 1 },
  { id: 35, dim: "AO", title: "我很容易感到压力。", keyed: 1 },
  { id: 36, dim: "HC", title: "我很少关心他人的事。", keyed: -1 },
  { id: 37, dim: "AO", title: "我很少感到情绪低落。", keyed: -1 },
  { id: 38, dim: "HC", title: "我能体谅别人的感受。", keyed: 1 },
  { id: 39, dim: "AO", title: "我常为各种事情担心。", keyed: 1 },
  { id: 40, dim: "HC", title: "我对别人的感受漠不关心。", keyed: -1 },
  { id: 41, dim: "AO", title: "我不容易被事情困扰。", keyed: -1 },
  { id: 42, dim: "HC", title: "我心肠很软。", keyed: 1 },
  { id: 43, dim: "AO", title: "我很容易心烦意乱。", keyed: 1 },
  { id: 44, dim: "HC", title: "别人很难真正了解我。", keyed: -1 },
  { id: 45, dim: "AO", title: "我很少感到烦躁。", keyed: -1 },
  { id: 46, dim: "HC", title: "我愿意抽出时间帮助别人。", keyed: 1 },
  { id: 47, dim: "AO", title: "我的情绪经常起伏波动。", keyed: 1 },
  { id: 48, dim: "HC", title: "我会对别人出言不逊。", keyed: -1 },
];

export const EXT_DIMENSIONS: Array<{ dim: ExtDim; left: { letter: string; label: string }; right: { letter: string; label: string }; topic: string }> = [
  { dim: "AO", left: { letter: "A", label: "果断" }, right: { letter: "O", label: "纠结" }, topic: "行事风格" },
  { dim: "HC", left: { letter: "C", label: "高冷" }, right: { letter: "H", label: "温暖" }, topic: "待人接物" },
];

export type Scores64 = Scores & Record<ExtDim, number>;

// answers 按题号 1-48 顺序排列；前 32 题复用 16 型计分，后 16 题按 keyed 求和（8-40，>24 取右极）
export function scoreAnswers64(answers: number[]): { type: string; scores: Scores64; dims: Array<DimResult | { dim: ExtDim; score: number; letter: string; label: string; pct: number; right: boolean }> } {
  const base = scoreAnswers(answers.slice(0, QUESTIONS.length));
  const scores = { ...base.scores } as Scores64;
  const extDims = EXT_DIMENSIONS.map((d) => {
    const sum = EXT_QUESTIONS.filter((q) => q.dim === d.dim).reduce((s, q) => s + (q.keyed === 1 ? answers[q.id - 1]! : 6 - answers[q.id - 1]!), 0);
    scores[d.dim] = sum;
    const right = sum > 24;
    const pole = right ? d.right : d.left;
    const pct = Math.round(((right ? sum - 24 : 24 - sum) / 16) * 100);
    return { dim: d.dim, score: sum, letter: pole.letter, label: pole.label, pct, right };
  });
  return { type: `${base.type}-${extDims[0]!.letter}-${extDims[1]!.letter}`, scores, dims: [...base.dims, ...extDims] };
}

const SUBTYPE_LABELS: Record<string, string> = { A: "果断", O: "纠结", H: "温暖", C: "高冷" };

// INTJ-A-H → 「果断·温暖」；16 型返回空串
export function subtypeLabel(type: string): string {
  return type.length === 8 ? `${SUBTYPE_LABELS[type[5]!] ?? ""}·${SUBTYPE_LABELS[type[7]!] ?? ""}` : "";
}

// 16 型通用称谓与画像美术方向（描述性资料，非测试题）
export const TYPE_META: Record<string, TypeMeta> = {
  INTJ: { name: "建筑师", brief: "独立而富有远见的战略家，凡事都要有周全的计划。", keywords: ["远见", "独立", "战略", "求知"], art: "深蓝与银灰为主，紫水晶点睛；夜空下的几何高塔与星图，人物手持罗盘远眺，冷静克制" },
  INTP: { name: "逻辑学家", brief: "对知识永不满足的思考者，热爱拆解一切理论。", keywords: ["好奇", "分析", "理论", "创新"], art: "青蓝与月白为主，琥珀金点睛；漂浮的公式与透明几何体环绕，人物托腮沉思，眼神明亮" },
  ENTJ: { name: "指挥官", brief: "大胆果断的领导者，总能找到或开辟一条路。", keywords: ["果断", "领导", "效率", "目标"], art: "墨蓝与正红为主，金色点睛；山巅棋盘与旗帜，人物立于高处指挥若定，气场强大" },
  ENTP: { name: "辩论家", brief: "聪明好奇的思想者，无法抗拒任何智力挑战。", keywords: ["机敏", "辩才", "点子", "挑战"], art: "紫罗兰与电光蓝为主，明黄点睛；火花与交错的光路，人物嘴角上扬抛出问题，灵动狡黠" },
  INFJ: { name: "提倡者", brief: "安静而神秘的理想主义者，却极有主见与感染力。", keywords: ["洞察", "理想", "坚定", "共情"], art: "深紫与月光白为主，暖金点睛；静谧湖面与一盏灯，人物目光温柔而坚定，宁静深远" },
  INFP: { name: "调停者", brief: "诗意善良的利他主义者，总愿意为人伸出援手。", keywords: ["诗意", "善良", "真诚", "想象"], art: "雾紫与藕粉为主，嫩绿点睛；云朵花园与飞舞的书页，人物怀抱发光的种子，柔软梦幻" },
  ENFJ: { name: "主人公", brief: "富有魅力的鼓舞者，能让听众如沐春风。", keywords: ["感召", "热忱", "利他", "联结"], art: "暖橙与珊瑚红为主，金色点睛；朝阳下的人群剪影与光带，人物张开双臂，温暖有力量" },
  ENFP: { name: "竞选者", brief: "热情洋溢的自由灵魂，总能找到微笑的理由。", keywords: ["热情", "自由", "创意", "乐观"], art: "明黄与珊瑚粉为主，天蓝点睛；气球与彩虹桥，人物跃起追逐光斑，明快活泼" },
  ISTJ: { name: "物流师", brief: "务实可靠的实干家，说到就一定做到。", keywords: ["可靠", "严谨", "秩序", "责任"], art: "石墨灰与藏青为主，铜金点睛；整齐的石阶与钟楼，人物稳步前行，沉稳可信" },
  ISFJ: { name: "守卫者", brief: "温暖尽责的守护者，默默照顾身边的每个人。", keywords: ["守护", "细致", "忠诚", "温暖"], art: "奶白与暖棕为主，浅绿点睛；屋檐下的灯火与围巾，人物提灯回望，安心妥帖" },
  ESTJ: { name: "总经理", brief: "出色的管理者，把事务与人员都安排得井井有条。", keywords: ["组织", "执行", "规则", "担当"], art: "深绿与米白为主，正红点睛；方正的立柱与旗帜阵列，人物叉腰而立，干练笃定" },
  ESFJ: { name: "执政官", brief: "热心肠的照顾者，让每个人都感到被欢迎。", keywords: ["热心", "周到", "合群", "奉献"], art: "蜜桃粉与奶油白为主，暖金点睛；长桌宴与花环，人物递出热茶，亲切热闹" },
  ISTP: { name: "鉴赏家", brief: "大胆务实的动手派，玩转一切工具与机械。", keywords: ["冷静", "动手", "灵活", "探索"], art: "钢青与炭黑为主，橙红点睛；齿轮与工具墙，人物挽袖修理飞行器，专注利落" },
  ISFP: { name: "探险家", brief: "灵活迷人的艺术家，随时准备探索新的可能。", keywords: ["审美", "随性", "敏感", "自由"], art: "湖绿与暖沙色为主，绯红点睛；画架与旷野小径，人物赤脚踩在颜料般的花田，自在烂漫" },
  ESTP: { name: "企业家", brief: "聪明果敢的行动派，享受在刀尖上起舞的刺激。", keywords: ["行动", "冒险", "敏锐", "魅力"], art: "烈焰橙与午夜蓝为主，银白点睛；赛道弯道与飞溅的光尘，人物俯身冲刺，动感十足" },
  ESFP: { name: "表演者", brief: "自发率真的开心果，有他们在就不会冷场。", keywords: ["活力", "率真", "慷慨", "闪耀"], art: "亮粉与鎏金为主，湖蓝点睛；舞台灯束与彩带，人物旋身谢幕，光芒四射" },
};
