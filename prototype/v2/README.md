# 百宝箱与健康小助手 静态交互原型（v2）

本目录为「百宝箱（toolbox）」与子应用「健康小助手（health-assistant）」的 iOS 原生感静态交互原型（纯 HTML / CSS / 原生 JS，无外部网络依赖）。

## 如何打开

### 方式一：本地静态服务（推荐）

在 `prototype` 目录下启动本地 HTTP 服务：

```bash
cd /Users/zhangming/Documents/workspace/personal/toolbox/prototype
python3 -m http.server 8080
```

浏览器访问：

- 登录页：`http://localhost:8080/v2/login.html`
- 百宝箱首页：`http://localhost:8080/v2/index.html`
- 健康小助手首页：`http://localhost:8080/v2/health/index.html`

### 方式二：直接双击打开

在访达（Finder）中直接双击 `/Users/zhangming/Documents/workspace/personal/toolbox/prototype/v2/login.html` 或 `v2/index.html` 即可在浏览器中浏览并点击所有页面跳转。

## 页面清单

### 公共资源（`v2/assets/`）

| 文件 | 说明 |
|---|---|
| `assets/ios.css` | 公共样式（设计令牌、自适应侧边栏/底部标签栏、毛玻璃导航栏、分组列表、底部面板、下拉菜单） |
| `assets/ios.js` | 公共脚本（滚动导航栏吸顶毛玻璃、`data-sheet` 面板开关、`data-menu` 下拉菜单、进度条入场动画） |

### 百宝箱（`v2/` 与 `v2/admin/`）

| 文件 | 页面 | 主要交互 |
|---|---|---|
| `login.html` | 登录 / 注册 | 登录与注册分段切换；演示管理员 / 普通用户登录（通过 `localStorage` 记录角色并控制「管理后台」入口显隐） |
| `index.html` | 百宝箱首页 | 今日健康摘要卡片（热量圆环 + 体重 / 睡眠 / 喝水指标，整卡跳 `health/index.html`）；应用宫格（健康小助手、知命点击弹出「即将接入」面板、两个待接入占位）；右栏今日 AI 用量与最近使用 |
| `me.html` | 个人中心 | 头像首字、昵称与用户名；修改昵称面板、修改密码面板、今日 AI 用量与分项调用明细；退出当前设备 / 退出所有设备底部确认面板 |
| `admin/users.html` | 管理后台 · 用户 | 实时搜索过滤；电脑端表格 / 手机端分组列表；点击用户打开编辑面板（角色切换、启用开关、每日 Token 上限、今日用量）并保存更新列表 |
| `admin/ai.html` | 管理后台 · AI 网关 | 额度与费用设置（默认每日 Token 100,000、全站每日费用上限 20 元、今日已花 3.42 元进度条）；五项用途路由（`vision` / `text` / `embedding` / `rerank` / `asr`）编辑面板；模型供应商（通义千问 DashScope、DeepSeek、硅基流动）新增与编辑面板；今日调用汇总与调用记录表 |
| `admin/apps.html` | 管理后台 · 应用 | 已登记应用列表（健康小助手 `/health`、知命 `/fate`）；应用编辑与「登记应用」新增面板（名称、入口路径、卡片接口路径、排序、启用开关、可见范围）；「重置凭证」单次展示新凭证并支持一键复制 |

### 健康小助手（`v2/health/`，共 11 页）

| 文件 | 页面 | 说明 |
|---|---|---|
| `health/index.html` | 今日 | 每日热量圆环与三大营养素进度、身体指标条（体重/体脂率/睡眠/步数/心率）、三餐与加餐折叠列表、AI 健康建议、今日食谱推荐、喝水记录与记体重面板 |
| `health/meal.html` | 记一餐 | 拍照识别、语音/文字输入、从常吃库或我的菜品库选择、调整克数实时重算热量与营养素 |
| `health/food.html` | 饮食 | 饮食历史日历与餐次汇总、我的菜品库（参考图与向量检索）、常吃食物库、食谱推荐 |
| `health/data.html` | 数据 | 体重、体脂率与身体成分、睡眠、步数与活动消耗、心率与血氧的趋势图表与历史记录 |
| `health/import.html` | 健康数据导入 | 从相册选图，AI 识别体重体脂、睡眠、步数、心率等指标，确认后入库 |
| `health/me.html` | 我的 | 个人健康档案、目标体重与每周减重速度、热量预算与喝水目标自动计算/手动覆盖 |
| `health/ask.html` | 健康问答（一期） | 大号提问框与常问问题、基于个人数据的流式回答（显示取数步骤与数据依据）、多会话，支持 `?q=` 直接提问 |
| `health/family.html` | 家人共享（二期） | 我分享给 / 分享给我的、添加家人并选择可见数据、只读查看家人今日数据 |
| `health/weekly.html` | 健康周报（二期） | 按周切换，本周概览、每日摄入柱图、分析与下周建议 |
| `health/checkup.html` | 体检报告（三期） | 上传照片或 PDF 提取指标、异常标记、与上次对比 |
| `health/onboarding.html` | 首次建档引导 | 首次进入健康小助手时填写性别、生日、身高、体重、活动量与目标体重，自动计算每日热量预算与三大营养素目标 |
