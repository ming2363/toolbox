// 本地假模型服务：按提示词关键字返回固定 JSON，用于不带真 Key 时把 AI 链路走通
// 用法：node dev/fake-llm.mjs，监听 127.0.0.1:4010；new-api 渠道类型选 OpenAI，Base URL 填 http://host.docker.internal:4010
// 环境变量：FAKE_FAIL=round1_bad_json|round2_error|stream_cut 手工验证兜底分支；FAKE_DISH=kungpao 让第 1 轮清单变成宫保鸡丁；FAKE_DISH=search 让第 2 轮对第 0 项选联网查询；
// FAKE_IMPORT=sleep|activity|heart 让健康数据导入识别返回对应类型（不设时是体重报告）
import http from "node:http";

const FAIL = process.env.FAKE_FAIL ?? "";
const MARK = "<<<JSON>>>";
const THOUGHT = "看到一碗白米饭和一盘番茄炒蛋，碗口约 11 厘米，米饭大约八分满。";
const round1Items = () => (process.env.FAKE_DISH === "kungpao"
  ? [{ name: "宫保鸡丁", kind: "dish", grams: 200, gramsBasis: "约一个盘子的三分之二", ingredients: [{ name: "鸡肉", grams: 150 }, { name: "花生", grams: 30 }, { name: "植物油", grams: 20 }], kcalPer100g: 280, proteinPer100g: 15, carbPer100g: 13, fatPer100g: 19, confidence: 0.8, dishId: null }]
  : [
    { name: "米饭", kind: "food", grams: 150, gramsBasis: "约一碗，八分满", ingredients: [], kcalPer100g: 120, proteinPer100g: 2.6, carbPer100g: 26, fatPer100g: 0.3, confidence: 0.9, dishId: null },
    { name: "番茄炒蛋", nameEn: "Stir-fried tomato and egg", kind: "dish", grams: 220, gramsBasis: "约一个 20 厘米盘子的三分之二", ingredients: [{ name: "番茄", nameEn: "Tomato", grams: 140 }, { name: "鸡蛋", nameEn: "Egg", grams: 70 }, { name: "花生油", nameEn: "Peanut oil", grams: 10 }], kcalPer100g: 95, proteinPer100g: 4.6, carbPer100g: 4.5, fatPer100g: 6.8, confidence: 0.8, dishId: null },
  ]);
const round1 = () => JSON.stringify({ items: round1Items() });
const round2 = (t) => JSON.stringify({ items: t.includes("宫保鸡丁")
  ? [{ index: 0, use: "food", foodId: "cn_dish:宫保鸡丁" }]
  : process.env.FAKE_DISH === "search"
  ? [{ index: 0, use: "search" }, { index: 1, use: "compose", parts: [{ foodId: "cn_fct6:043119", grams: 140 }, { foodId: "cn_fct6:111101x", grams: 70 }, { foodId: "cn_fct6:192007", grams: 10 }] }]
  : [{ index: 0, use: "food", foodId: "cn_fct6:012401x" }, { index: 1, use: "compose", parts: [{ foodId: "cn_fct6:043119", grams: 140 }, { foodId: "cn_fct6:111101x", grams: 70 }, { foodId: "cn_fct6:192007", grams: 10 }] }] });

// 健康数据导入的识别结果，字段按 health-assistant/lib/server/import/health-image.ts 的 ImportResult 写
const importAnswer = () => {
  if (process.env.FAKE_IMPORT === "sleep") return { type: "sleep", date: today, fields: { totalMin: 412, score: 86, bedTime: "23:40", wakeTime: "07:10", deepMin: 95, lightMin: 230, remMin: 87, awakeCount: 2, awakeMin: 12, efficiencyPct: 92, avgHr: 58, avgSpo2: 97, avgResp: 15 } };
  if (process.env.FAKE_IMPORT === "activity") return { type: "activity", date: today, fields: { steps: 8652, activeKcal: 312, distanceKm: 6.1, exerciseMin: 45 } };
  if (process.env.FAKE_IMPORT === "heart") return { type: "heart", date: today, fields: { restingHr: 62, avgHr: 74, avgSpo2: 98, avgStress: 35 } };
  return { type: "weight_report", measuredAt: `${today} 07:30`, fields: { weightKg: 69.4, bmi: 24, bodyFatPct: 22.1, muscleKg: 51.2, visceralFat: 8, bmrKcal: 1580 } };
};

const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
const usage = { prompt_tokens: 1200, completion_tokens: 300, total_tokens: 1500 };
const log = [];
let lastRequest = null;

function textOf(messages) {
  return JSON.stringify(messages ?? []);
}

function answerFor(body) {
  const t = textOf(body.messages);
  // 第 2 轮选择的判断放在「你是营养师」之前（第 2 轮的消息里也带着第 1 轮的对话）
  if (t.includes("请为每种食物选定数据来源")) return JSON.parse(round2(t));
  if (t.includes("联网查询这种食物")) return { kcalPer100g: 98, proteinPer100g: 5.1, carbPer100g: 4.8, fatPer100g: 6.6, source: "假数据" };
  // 修 JSON 重试和菜品估算会走到这里
  if (t.includes("你是营养师")) return { items: round1Items() };
  if (t.includes("作为体重报告") || t.includes("识别这张健康类 App 页面")) return importAnswer();
  if (t.includes("家常菜「")) return { kcalPer100g: 88, proteinPer100g: 5, carbPer100g: 6, fatPer100g: 5 };
  if (t.includes("家常菜营养师")) return { recipes: [
    { name: "清蒸鲈鱼配杂粮饭", kcal: 520, proteinG: 38, carbG: 55, fatG: 12, note: "补蛋白，油少", ingredients: "鲈鱼 200 克、杂粮饭 200 克", steps: ["鱼划刀上锅蒸 8 分钟", "淋蒸鱼豉油"], items: [{ name: "清蒸鲈鱼", grams: 200, kcalPer100g: 105, proteinPer100g: 18.6, carbPer100g: 0, fatPer100g: 3.4 }, { name: "杂粮饭", grams: 200, kcalPer100g: 155, proteinPer100g: 3.5, carbPer100g: 33, fatPer100g: 1 }] },
    { name: "西兰花炒虾仁", kcal: 300, proteinG: 30, carbG: 10, fatG: 14, note: "高蛋白低碳水", ingredients: "虾仁 150 克、西兰花 200 克", steps: ["焯西兰花", "下虾仁翻炒"], items: [{ name: "西兰花炒虾仁", grams: 350, kcalPer100g: 86, proteinPer100g: 8.6, carbPer100g: 2.9, fatPer100g: 4 }] },
  ] };
  if (t.includes("周报要点")) return { items: [{ title: "热量控制稳定", detail: "本周平均摄入 1650 千卡，低于预算 250 千卡。" }, { title: "睡眠偏晚", detail: "平均 00:40 入睡，比上周晚 20 分钟。" }, { title: "下周先做一件事", detail: "每天 23:30 前放下手机。" }] };
  if (t.includes("3–5 条建议")) return { items: [{ title: "晚饭减点主食", detail: "近 7 天平均摄入 2100 千卡，超出预算 200 千卡，晚饭米饭减半。" }, { title: "早点睡", detail: "近 7 天平均 00:40 入睡，尽量提前到 23:30。" }, { title: "多走路", detail: "日均步数 4200，目标先到 6000。" }] };
  if (t.includes("这是一页体检报告")) return { reportDate: today, title: "年度体检", org: "测试体检中心", items: [{ category: "血脂", name: "总胆固醇", value: "6.1", unit: "mmol/L", refRange: "3.1-5.7", flag: "high" }, { category: "血脂", name: "甘油三酯", value: "1.2", unit: "mmol/L", refRange: "0.4-1.7", flag: "" }, { category: "血常规", name: "血红蛋白", value: "150", unit: "g/L", refRange: "130-175", flag: "" }] };
  return {};
}

function streamChat(body, res) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  const t = textOf(body.messages);
  if (t.includes("你是营养师") && !t.includes("请为每种食物选定数据来源")) {
    // 第 1 轮：先逐块吐观察文字，再吐标记（拆成两块）和清单 JSON
    const json = FAIL === "round1_bad_json" ? round1().slice(0, -1) : round1();
    const cut = MARK.slice(0, 5);
    const parts = [THOUGHT.slice(0, 7), THOUGHT.slice(7), `\n${cut}`, `${MARK.slice(5)}\n`, json.slice(0, 120), json.slice(120)];
    let i = 0;
    const timer = setInterval(() => {
      if (i < parts.length) { send({ choices: [{ delta: { content: parts[i++] } }] }); return; }
      clearInterval(timer);
      send({ choices: [{ delta: {}, finish_reason: "stop" }] });
      send({ choices: [], usage });
      res.write("data: [DONE]\n\n");
      res.end();
    }, 200);
    return;
  }
  const hasToolResult = (body.messages ?? []).some((m) => m.role === "tool");
  if (FAIL === "stream_cut" && !globalThis.__cutOnce) {
    // 只在第一次带工具结果的请求（回答流）时断开：先吐两块文字再断，前端能看到半截后被清掉
    globalThis.__cutOnce = true;
    send({ choices: [{ delta: { content: "**近 7 天**你平均睡了 6 小时 40 分，" } }] });
    send({ choices: [{ delta: { content: "入睡偏晚。\n\n" } }] });
    setTimeout(() => res.destroy(), 50);
    return;
  }
  if (body.tools && !hasToolResult) {
    send({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "get_sleep", arguments: "" } }] } }] });
    send({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "{\"days\":7}" } }] } }] });
    send({ choices: [{ delta: {}, finish_reason: "tool_calls" }] });
  } else {
    const parts = ["**近 7 天**你平均睡了 6 小时 40 分，", "入睡偏晚。\n\n", "建议每天 23:30 前上床。"];
    let i = 0;
    const timer = setInterval(() => {
      if (i < parts.length) { send({ choices: [{ delta: { content: parts[i++] } }] }); return; }
      clearInterval(timer);
      send({ choices: [{ delta: {}, finish_reason: "stop" }] });
      send({ choices: [], usage });
      res.write("data: [DONE]\n\n");
      res.end();
    }, 300);
    return;
  }
  send({ choices: [], usage });
  res.write("data: [DONE]\n\n");
  res.end();
}

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);
  log.push(`${new Date().toISOString()} ${req.method} ${req.url} ${raw.length}B`);
  if (req.method === "POST") lastRequest = { url: req.url, body: raw.toString("utf8") };
  const json = (o) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  if (req.url.endsWith("/chat/completions")) {
    const body = JSON.parse(raw.toString() || "{}");
    if (FAIL === "round2_error" && textOf(body.messages).includes("请为每种食物选定数据来源")) { res.writeHead(500, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: { message: "fake round2 error" } })); }
    if (body.stream) return streamChat(body, res);
    return json({ choices: [{ message: { content: JSON.stringify(answerFor(body)) }, finish_reason: "stop" }], usage });
  }
  if (req.url.endsWith("/embeddings")) {
    const body = JSON.parse(raw.toString() || "{}");
    return json({ data: (body.input ?? []).map(() => ({ embedding: [0.11, 0.52, 0.33, 0.71, 0.25] })), usage: { total_tokens: 900 } });
  }
  if (req.url.endsWith("/images/generations")) return json({ created: Math.floor(Date.now() / 1000), data: [{ url: "https://example.aliyuncs.com/fake.png" }] });
  if (req.url.endsWith("/rerank")) return json({ results: [{ index: 0, relevance_score: 0.9 }], usage: { total_tokens: 100 } });
  if (req.url.endsWith("/audio/transcriptions")) return json({ text: "一碗米饭和一份青菜" });
  if (req.url === "/log") { res.writeHead(200); return res.end(log.join("\n")); }
  // 联调时看最近一次请求的提示词
  if (req.url === "/last") { res.writeHead(200, { "content-type": "application/json; charset=utf-8" }); return res.end(JSON.stringify(lastRequest)); }
  res.writeHead(404); res.end("{}");
// 绑定 0.0.0.0：Docker 里的 new-api 通过 host.docker.internal 访问本机服务
}).listen(4010, "0.0.0.0", () => console.log("fake llm on 4010"));
