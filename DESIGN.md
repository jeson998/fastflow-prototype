# Design System: FastFlow（快流）

## 1. Visual Theme & Atmosphere

FastFlow 是面向**小团队**的桌面优先效率工作台，以一条统一信息流串联 **闪念 → 待办 → 看板 → 账本**，将**常驻侧边迷你 Dock 随呼随隐**、**多维泳道任务编排**与**三层作用域小团队财务记账**收敛于同一套安静、克制、高密可读的 Craft 级编辑界面。

- **Atmosphere:** quiet, tactile, editorial, focused, zero-chrome bloat
- **Density:** 4/10 — 信息密度高而有呼吸感；`940 × 640 px` 视口下真实内容区高度占比 ≥ 80%
- **Theme Strategy:** 双主题系统（**Warm Paper 浅色** / **Warm Graphite 深色**），**默认跟随操作系统 `prefers-color-scheme`**，支持一键手动切换并实时广播至主窗与 Dock 双窗
- **Primary Metaphor:** 信息跑道（Information Runway）—— 想法先进入全局捕获栏或闪念箱，随后一键流转为待办、看板任务或报销账单，并保留可点击的双向溯源链路
- **Progressive Disclosure:** 列表与看板默认保持低噪；完整字段、子任务、依赖、报销审批与删除操作收敛在按需滑出的 `ContextInspector` 右侧抽屉中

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

## 4. Dual-Host & Native Windows Shell Geometry

FastFlow 共享同一套 `@fastflow/web` 前端，同时支持 **Windows 原生双窗桌面态（Tauri 2）** 与 **浏览器全屏工作台态（Web）**：

1. **常驻侧边迷你 Dock（原生 `dock` 窗口）**
   - 原生透明窗口尺寸 `92 × 460 px`（`decorations: false`, `transparent: true`, `shadow: false`, `alwaysOnTop: true`, `skipTaskbar: true`），居中包裹 **`52px` 宽实体 Dock**（左右各预留 `20px` 透明防裁切缓冲），采用 **`4px` 窄圆角**，无浮夸大胶囊圆角。
   - 顶部提供隐式拖拽区支持任意位置停靠并持久化 `dock-window.json`；与主面板通过 `-12px` 窗口重叠形成精确 `8px` 光学间距。
   - 能力顺序固定为：**快速捕获（+） → 闪念 → 待办 → 看板 → 账本 → 搜索 / 双主题切换 → 底部成员头像（同步状态点）**。
   - 底部头像右下角状态点真实映射四态：`offline`（Muted 灰）、`synced`（Positive 绿）、`syncing`（Warning 琥珀微脉冲，尊重 `prefers-reduced-motion`）、`error`（Negative 红）。

2. **主工作面板（原生 `main` 窗口）**
   - 默认工作区尺寸 `940 × 640 px`，切换至看板视图自动扩宽至 `1180 × 680 px`（最小 `720 × 500 px`），并按视图组记忆用户手动调整后的尺寸。
   - 外框采用 **`0px` 锐利直角**，在 Windows 11 下通过 Win32 `DwmSetWindowAttribute(DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_DONOTROUND = 1)` 显式禁用系统强制圆角，杜绝边缘毛刺与圆角裁切伪影。
   - 四边与四角内置 **8 向无边框缩放手柄**（`WindowResizeHandles`：`North / South / East / West / NorthEast / NorthWest / SouthEast / SouthWest`），调用 Tauri 原生 `startResizeDragging`。
   - 支持全局快捷键（`Ctrl+Shift+Space` / `Ctrl+Alt+Space`）随呼随隐、系统托盘控制、失焦自动隐藏（含 Dock 切换防抖与文件对话框 `blur_lock` 保护）以及顶栏图钉（Pin）锁定。

3. **Web 全屏态**
   - 浏览器中默认展示桌面浮窗预览态，并可一键切换至全屏侧栏态（支持左侧 Rail 展开查看团队项目筛选与统计计数）。

## 5. TopBar Navigation, Capture & Core Views

### TopBar 主导航与全局捕获栏（`TopCaptureBar`）

- 顶栏单行集成 **主导航 Tab（`闪念 / 待办 / 看板 / 账本`）**、**全局自然语言捕获输入框** 与右侧精简控制区（命令面板 `Ctrl+K`、双主题切换、置顶图钉/宿主切换、收起面板）。
- 全局捕获支持自然语言实时解析并展示解析预览条：识别项目 `#项目`、负责人 `@成员`、日期、优先级、金额与报销关键词、多实体混合输入以及 `/` 快捷命令；明确避免将「整理 11 月报销凭证」中的月份数字误判为账单金额。

### 待办视图（`TasksView`）

- 轻量分组 Tab（`今日 / 本周 / 收件箱 / 全部`）与「仅看我的」切换；行式编辑排版，使用 1px 发丝线分隔，点击任意行唤出右侧 `ContextInspector` 编辑子任务、前置依赖、截止日期与摘要。

### 看板视图（`KanbanView` — 默认多维信息泳道）

- **默认视图模式为「项目泳道（Project Swimlanes）」**，每条项目泳道头部同时呈现项目标识点、任务进度统计与**当月项目支出/预算摘要**，将任务推进与成本控制直接关联。
- 支持一键切换四种组织视角：**项目泳道 / 成员泳道 / 优先级泳道 / 平铺列**。
- 固定四列流转：**本周待办 (`week`) → 进行中 (`doing`) → 待验收 (`review`) → 已完成 (`done`)**。
- 支持**跨列且跨泳道**拖放（例如把任务从「品牌升级 / 本周待办」拖入「快流核心 / 进行中」，自动同步更新 `column`、`projectId`、`assigneeId` 或 `priority` 并触发本地落盘与云同步）。

### 账本视图（`LedgerView`）

- 顶部为严格单行 **`36px` 作用域子栏**：支持 **团队公账 / 个人账 / 项目账** 三层作用域切换（项目账使用自定义项目下拉菜单，禁用原生 `<select>`），右侧配合月份切换与类型筛选。
- 内置月度结余摘要、净现金流趋势图与**待报销与审批队列**，支持一键推进报销状态（`pending → approving → payout → reimbursed → reconciled`）并在 `ContextInspector` 中编辑收据备注与付款人。

### 闪念视图（`NotesView`）

- 支持置顶、标签筛选与一键「转为待办」/「转为账单」，流转后在闪念卡片与目标实体详情中保留可点击的双向溯源链接。

### 同步浮层与自绘浮层控件（`SyncPopover` / `DatePickerPopover` / `CommandPalette`）

- `SyncPopover` 支持配置与测试同步服务地址（默认 `VITE_API_URL` 或 `http://127.0.0.1:8787`，一键 `GET /health` 测试连接）、登录/注册、切换已加入团队工作区、按邮箱共享工作区成员、立即同步、JSON 导出/导入与演示数据重置，并明确标注当前本地存储引擎（桌面端 `SQLite` / 浏览器端 `IndexedDB`）。
- 所有日期与枚举选择均采用应用内自绘双主题浮层（`DatePickerPopover`、自定义菜单），严禁出现原生 `<select>` 与 `<input type="date">`。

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
