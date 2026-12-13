# Design System: FastFlow（快流 `v0.3.1` 人机协同研发控制台视觉规范）

## 1. Visual Theme & Atmosphere

FastFlow 是面向**小团队**的桌面优先轻巧效率工作台，以「3 秒轻巧心流」为核心铁律，串联 **极速捕捉 → 待办 → 看板 → 账本 → 闪念**。

- **Atmosphere:** quiet, tactile, editorial, focused, zero-chrome bloat
- **Density:** 4/10 — 信息密度高而有呼吸感；单行 `48px` 页头、移除常驻底栏，`940 × 640 px` 视口下真实内容区高度占比 ≥ 88%
- **Theme Strategy:** 双主题系统（**Warm Paper 浅色** / **Warm Graphite 深色**），**默认跟随操作系统 `prefers-color-scheme`**，在头像设置弹层内一键切换并实时广播至三窗（`dock` / `main` / `capture`）
- **Primary Metaphor:** 信息跑道（Information Runway）—— 任意时刻通过 Spotlight 浮条或顶栏自然语言/贴图捕捉；任务与闪念秒写，**所有记账 100% 先进入强制「待确认预览卡」**，人眼确认后才写入正式账本
- **Progressive Disclosure:** 列表行精简为 4 要素、看板卡片严守两行黄金法则（`~72px`）、任务详情抽屉首屏仅展示核心属性 + 子任务 + 团队简评，高级排期与依赖默认折叠

## 2. Color Palette & 13 WCAG AA Semantic Tokens

所有颜色唯一来源于 `@fastflow/ui`（`packages/ui/src/tokens.css` & `tokens.ts`），正文字色与次级文字均通过 **WCAG AA** 对比度校验（浅色 ≥ 5.0:1，深色 ≥ 4.9:1），绝不使用纯黑 `#000000` 或纯白 `#FFFFFF`。

| # | Semantic Token | Warm Paper (`light`) | Warm Graphite (`dark`) | Role & Usage |
| :- | :--- | :--- | :--- | :--- |
| 1 | `--ff-bg-rail` | `#EAE6DC` | `#111110` | 侧边窄轨与外围层次底色 |
| 2 | `--ff-bg-canvas` | `#F2EFE7` | `#161615` | 工作台画布底色、次级输入槽与泳道槽底 |
| 3 | `--ff-bg-surface` | `#FBFAF6` | `#1F1F1D` | 主工作面板、Dock 实体表面、卡片与浮层 |
| 4 | `--ff-bg-raised` | `#E7E3D8` | `#282825` | 抬升按钮、悬停态与轻分组高亮面 |
| 5 | `--ff-ink-primary` | `#191A16` | `#EFECE6` | 主标题、正文与核心图标描边 |
| 6 | `--ff-ink-secondary` | `#4F5049` | `#B4B1A8` | 导航次级标签、说明文字与字段名 |
| 7 | `--ff-ink-muted` | `#68665E` | `#8E8C84` | 时间戳、快捷键提示、元数据与离线点 |
| 8 | `--ff-border-subtle` | `rgba(25, 26, 22, 0.08)` | `rgba(239, 236, 230, 0.08)` | 1px 列表与列间发丝分隔线 |
| 9 | `--ff-border-strong` | `rgba(25, 26, 22, 0.16)` | `rgba(239, 236, 230, 0.16)` | 窗口外框、表单边框与结构分割线 |
| 10 | `--ff-accent` / `--ff-accent-soft` | `#B8472E` / `rgba(184, 71, 46, 0.10)` | `#E06A4E` / `rgba(224, 106, 78, 0.14)` | 唯一品牌强调色（陶土流信号）：聚焦态、当前路由、关键流转 |
| 11 | `--ff-cta-bg` / `--ff-cta-ink` | `#191A16` / `#FBFAF6` | `#EFECE6` / `#161615` | 主操作按钮（快速捕获、主提交 CTA）高对比配色对 |
| 12 | `--ff-positive` (`-soft`) | `#16794B` (`rgba(..., 0.10)`) | `#4CC38A` (`rgba(..., 0.14)`) | 收入金额、已报销/已对账与云同步 `synced` 在线绿点 |
| 13 | `--ff-negative` & `--ff-warning` (`-soft`) | `#C43B2B` / `#9A6112` | `#E56353` / `#D9A043` | 支出/高优/同步异常 `error`（红）与审批中/同步中 `syncing`（琥珀） |

- 品牌强调色 `--ff-accent` 在可见界面面积占比不超过 8%。
- 任何状态均不得仅靠颜色传达：必须同时配以文字标签、图标、位置或数值符号。

## 3. Typography Rules (Zero-CDN Local Stack)

- **Sans Stack:** `"Geist", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans SC", system-ui, -apple-system, sans-serif`
- **Mono Stack:** `"Geist Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace`（用于金额、日期、版本号、计数、快捷键与 API 地址，数值强制 `font-variant-numeric: tabular-nums`）
- **Weight Ceiling:** 严禁使用 `font-weight >= 700`（正文 `400`，标签/标题/强调 `500–600`），避免中文字体发糊与卡片视觉噪音。
- **Legibility Floor:** 除 `<kbd>` 键帽外，任何直接可读文本字号不得低于 `12px`。

## 4. Tri-Window Native Shell & Dual-Modal Visibility

FastFlow 共享同一套 `@fastflow/web` 前端，同时支持 **Windows 原生三窗桌面态（Tauri 2）** 与 **浏览器全屏工作台态（Web）**：

1. **温润圆角胶囊 Dock（原生 `dock` 窗口，精简 6 钮）**
   - 原生透明窗口尺寸 `84 × 328 px`（`decorations: false`, `transparent: true`, `shadow: false`, `alwaysOnTop: true`, `skipTaskbar: true`），居中包裹 **`52 × ~288px` 全圆角胶囊（`border-radius: 9999px`）**，左右各预留 `16px` 柔和投影呼吸区。
   - 顶部捕捉钮为 **`40 × 40px` 正圆**；视图钮为 **`38 × 38px` 正圆底**，激活态配左侧 `3 × 12px` 陶土圆角激活条。
   - 严格精简为 **6 钮**：`● + 极速捕捉` | 分割线 | `待办 · 看板 · 账本（含待确认/待审批角标）· 闪念` | 分割线 | `○ 头像设置（同步、主题、AI 开关、权限视角、失焦隐匿选项）`。

2. **Spotlight 极速捕捉浮条（原生 `capture` 窗口）**
   - 透明无框置顶窗 `580 × 420 px`（默认仅渲染顶部 `560 × 60px` 圆润捕捉浮条，贴图/解析时自然向下延展），由 Dock `+` 或全局快捷键 `Ctrl+Shift+Space` 直接呼出。
   - **智能 `dirty` 防丢保护**：仅当输入为空且无贴图（`!dirty`）时失焦自动收起；一旦输入文字或粘贴/拖入截图，失焦绝不消失。

3. **稳态主工作面板（原生 `main` 窗口）**
   - 默认工作区尺寸 `940 × 640 px`，看板自动扩宽至 `1180 × 680 px`；外框 `0px` 直角（禁用 Win11 DWM 圆角）+ 8 向无边框缩放手柄 + 开启 `dragDropEnabled: true`。
   - **默认取消失焦自动隐藏（`auto_hide_on_blur = false`）**：切微信、核发票、截屏、拖图时主面板稳如泰山；`Pin` 回归纯粹 `Always-on-Top`；点击被盖住面板对应的 Dock 图标优先唤到最前聚焦，仅当 `visible && focused` 时再点才收起。

## 5. Single-Row 48px Header, High-Interaction Kanban & Restrained Smart Ledger

### 单行 `48px` 页头与零常驻底栏（`TopCaptureBar`）

- 砍掉桌面态重复的 5 文字导航 Tab、重复主题按钮与常驻 `28px` `KeycapBar`（快捷键表移入 `Ctrl+K` 面板底部），将视图标题、1~2 项核心轻筛选、自然语言/贴图捕捉框与右上角 `搜索 / Pin / 收起` 合为单行 `48px` 页头。

### 极简高交互研发看板、编排配置与 10 秒复核抽屉（`KanbanView` / `OrchestrationConfigModal` / `ContextInspector`）

- 默认平铺 4 列升级为研发协同语义 **`待领取 | 处理中 | 待复核 | 已完成`**，视图切换保持 **`平铺 | 按成员 | 本周`** + `[需求池 N]` + 条件浮现的 `[待拍板 N]` + 单个 `项目 ▾`（含研发档案入口）+ `[拆单]` + `[编排]` 轻入口。
- 顶部 **人机同构头像负载栏** 并列展示真人（圆头像）与 VibeCoding Agent（圆角方标 + `Bot` 线性图标），支持单击过滤与 **Drop-to-Assign 拖放转派**；看板内部全链路采用 **Pointer Events 拖拽**。
- 卡片严守两行黄金法则（`~76px`），脚注区仅按优先级露出 1 枚关键信号（`3轮熔断` / `待拍板` / `门禁全绿` / 五格进度微脉冲 / `打回第N轮 · 已升档`），零长日志与毫秒倒计时噪音。
- **后台编排配置弹窗（`OrchestrationConfigModal`）** 与 **智能拆单预览确认卡（`DecompositionPreviewModal`）** 均严格约束高度（`max-height: min(576px, calc(100vh - 48px))`），在 `940 × 640` 桌面视口内采用左右分栏/内部滚动 + 吸底保存栏，零截断溢出、零原生 `<select>`。
- **10 秒人类抽屉操作台**：按任务状态首屏置顶「交付反馈单（第 N 版 + 本轮增量修改高亮 + 验收通过 / 打回修改沉淀规范）」「连续多轮问答拍板卡（前序问答楼层 + 写码中途分支检查点 + 选项/自由补充三合一回复）」或「执行脉搏 + 30s 探路方案 + 中途叮嘱输入框」；历史问答与多版交付默认折叠收起不占首屏高度，底部附只读「流转审计时间线」。
- **人机名册与 MCP 接入中心（`AgentRosterModal`）**：同弹窗内平铺展示财务四重隔离提示、一次性 Token 签发、以及「MCP 直连配置 JSON」与「CLI 巡检命令」双标签与双一键复制按钮。

### 克制三级智能记账 & 首屏直出流水账本（`LedgerView` / `BillStagingModal`）

- 账本顶部压缩为**单行紧凑汇总条**，主区按 **`流水 | 报表`** 分离，默认首屏直出对账流水与待报销队列；重写紧凑 **`≤ 420px`** `QuickBillModal` 绝不溢屏。
- **AI 克制分工**：默认常开 0ms 本地离线快判与口语模糊引擎（省位数字、相对日期、无 `@/#` 模糊实体匹配）；多模态 VLM 增强开关**默认关闭（`OFF`）**，按需在头像菜单开启（BYOK / 服务端 `/ai/parse-ledger` 代理，12s 超时自动回退本地）。
- **强制待确认预览卡（`BillStagingModal`）**：所有记账入口必须先经左图右单预览确认卡（低置信琥珀虚线 `?` 提示、3 天重账提醒、多笔队列与「暂存待确认箱」），确认后才写入正式账本并支持 `Ctrl+Z` 撤销。

## 6. Interaction & Motion

- 统一缓动曲线：`cubic-bezier(0.22, 1, 0.36, 1)`（快交互 `140ms`、浮层 `180ms`、抽屉 `220ms`）。
- 仅对 `transform` 和 `opacity` 施加动画，不触发布局抖动；全局尊重 `prefers-reduced-motion`。
- 禁止无意义的持续装饰动效；仅当 `data-sync="syncing"` 时允许同步状态点做克制的透明度微脉冲。

## 7. Anti-Patterns — Never Do

- 禁止使用任何渐变背景（`linear-gradient` / `radial-gradient`）、毛玻璃（`backdrop-filter`）、霓虹发光或悬浮光斑。
- 禁止使用纯黑 `#000000`、纯白 `#FFFFFF` 或装饰性 Emoji / `✦` 符号。
- 禁止使用 `font-weight >= 700` 或小于 `12px` 的正文与标签文字（`<kbd>` 除外）。
- 禁止使用原生 `<select>` 或 `<input type="date">`。
- 禁止在主工作面板恢复 Win11 DWM 圆角或堆叠多层卡片套卡片（card-in-card）。

## 8. Visual & Storage Ownership Convergence

- **唯一视觉规范与 Token 源**：本文件（`DESIGN.md`）+ `@fastflow/ui`（`packages/ui/src/tokens.css` & `tokens.ts`）。
- **唯一产品前端**：`apps/web`（React 19 + TypeScript + Vite），由桌面端（`apps/desktop` Tauri 2）与 Web 端共同消费。
- **双端持久化收口**：Windows 桌面端通过单一 `rusqlite (bundled)` 通道直连本地 `fastflow.sqlite3`（WAL + 外键 + 事务批处理），Web 端通过 IndexedDB 持久化；两端共享同一 `@fastflow/sync` outbox/cursor/tombstone 同步协议与 `server/api` 云端服务。
- **归档与冻结边界**：`archive/prototype-v8/` 仅供历史参考；`apps/chrome-extension`、`apps/utools`、`apps/mobile` 处于冻结状态，不参与主线构建与视觉决策。
