# FastFlow 收敛重构与演进计划

> 产品北极星：**小团队使用 + 桌面随时呼出/随时隐藏 + 强大任务编排 + 小团队财务管理记账**。
>
> 工程策略：**唯一主干 `main` + 唯一产品前端 `apps/web`（React 19 + `@fastflow/ui` + `DESIGN.md` tokens）+ Windows Tauri 2 桌面优先收敛**。

## 当前实施状态（Phase 0 收敛归位）

- **活跃主线**：
  - 唯一开发主干：`main`（历史长期平台分支已清理归位）。
  - 唯一产品前端：`apps/web`（React 19 + TypeScript + Vite + `@fastflow/ui`）。
  - Windows 桌面宿主：`apps/desktop`（Tauri 2 + SQLite）。默认交互形态确定为**「常驻侧边迷你 Dock + 全局快捷键呼出 + 失焦自动隐藏」**，实验性 Rust 双窗壳已完整保全于 `exp/tapnow-dock-shell`，待 Phase 1 与 `@fastflow/web` 合轨。
  - 共享核心与服务端：`packages/*` 与 `server/api`（PostgreSQL + 本地优先同步基础）。
- **已冻结端**：`apps/chrome-extension`、`apps/utools`、`apps/mobile`（macOS / iPadOS）当前明确冻结，不再消耗迭代精力也不进入默认构建/类型门禁，待 Windows 桌面 + Web 跑稳后再评估重启。
- **已归档基线**：早期单文件原型及 `stitch-taskflow.css` 冻结覆盖层已迁入 `archive/prototype-v8/`，仅供交互参考，退出产品主线。

## 1. 产品北极星与收敛策略

FastFlow 的核心不是再做一个孤立的 Todo 或 Kanban，而是为小团队提供一条随时可呼出、用完即隐藏的统一信息流：

```text
侧边迷你 Dock / 全局快捷键呼出 → 自然语言捕捉 → 闪念 / 待办 / 看板编排 / 小团队账本 → 失焦自动隐藏
```

四大核心定位：

1. **小团队使用**：轻量协作工作区、成员/项目清晰归属与后续云端同步。
2. **桌面随时呼出 / 随时隐藏**：常驻侧边迷你 Dock + 全局快捷键呼出 + 失焦自动隐藏。
3. **强大任务编排**：闪念一键转任务，待办与看板同一模型实时联动，支持多维编排与追踪。
4. **小团队财务管理记账**：账本收支记录、分类/项目归集、月度结余与预算复盘。

当前平台收敛顺序：

1. **第一优先级（当前活跃）**：`apps/web`（唯一产品前端）+ `apps/desktop`（Windows Tauri 2 桌面端）+ `packages/*` + `server/api`。
2. **冻结暂缓（待主线稳定后再评估）**：`apps/chrome-extension`、`apps/utools`、`apps/mobile`（macOS / iPadOS）。

核心原则：一个共享的 TypeScript 业务核心、唯一产品前端 `apps/web`、单主干 `main`。平台差异只存在于宿主外壳和能力适配器中，严禁复制业务逻辑或维护第二套视觉系统。

## 2. 历史基线归档

早期静态单文件原型及过渡皮肤已统一归档至 `archive/prototype-v8/`：

- [archive/prototype-v8/snapdo-prototype-v4.html](./archive/prototype-v8/snapdo-prototype-v4.html)：早期单文件原型主入口。
- [archive/prototype-v8/fastflow-v8.js](./archive/prototype-v8/fastflow-v8.js)：早期状态、渲染与交互逻辑。
- [archive/prototype-v8/fastflow-v8.css](./archive/prototype-v8/fastflow-v8.css) 与 [archive/prototype-v8/fastflow-todoist-theme.css](./archive/prototype-v8/fastflow-todoist-theme.css)：早期原型样式。
- [archive/prototype-v8/stitch-taskflow.css](./archive/prototype-v8/stitch-taskflow.css)：早期桌面宿主冻结覆盖层。
- [SPEC.md](./SPEC.md) 与 [DESIGN.md](./DESIGN.md)：产品规格与唯一设计系统规范。

`archive/prototype-v8/` 仅供交互参考，已退出产品主线。Phase 0 期间仅由 `scripts/build-desktop-frontend.mjs` 过渡引用以保证桌面壳可编译，将在 Phase 1 合轨 `@fastflow/web` 后彻底解耦。

## 3. 目标技术架构

### 3.1 技术栈

- 前端：React + TypeScript + Vite
- UI：自有设计系统，逐步组件化
- 状态：Zustand 或等价轻量 Store
- Web 本地存储：IndexedDB
- 桌面 / 移动本地存储：SQLite
- 桌面 / 移动外壳：Tauri 2
- Chrome：Manifest V3 + Side Panel + Service Worker
- uTools：React/Vite 页面 + `plugin.json` + `preload.js`
- Microsoft Store：先 PWA，原生能力不足时再使用 Tauri + MSIX
- 服务端：TypeScript API + PostgreSQL
- 实时同步：WebSocket 或 SSE + 版本化变更日志
- 测试：Vitest + Playwright
- 质量：ESLint + Prettier + TypeScript strict + CI

### 3.2 Monorepo 目标目录

```text
apps/
  web/                 # 官网和完整 Web 应用
  chrome-extension/    # Chrome Side Panel、Popup、Service Worker
  utools/              # uTools plugin.json 和平台适配
  desktop/             # Tauri macOS / Windows
  mobile/              # Tauri iPadOS，后续可替换为 SwiftUI 外壳

packages/
  domain/              # Task、Note、Bill、Project 等领域模型
  application/         # 创建、转换、筛选、同步等业务用例
  ui/                  # 跨平台共享组件和设计 Token
  stores/              # 状态管理
  storage/             # Storage 接口及各平台实现
  sync/                # 变更日志、冲突处理、同步客户端
  ai/                  # Intent Parser 和结构化动作
  platform/             # 通知、快捷键、剪贴板、窗口等能力接口

  config/              # TypeScript、ESLint、构建共享配置

server/
  api/                 # 认证、工作区、同步、备份
  migrations/           # 数据库迁移

tests/
  e2e/
  fixtures/
```

## 4. 必须坚持的架构规则

### 4.1 业务核心不得依赖平台

`domain`、`application`、`sync` 不得直接引用：

- `window.utools`
- `chrome.*`
- Tauri API
- DOM 查询
- `localStorage`

平台能力统一通过接口注入：

```ts
interface StorageAdapter {
  get<T>(key: string): Promise<T | null>
  set<T>(key: string, value: T): Promise<void>
  remove(key: string): Promise<void>
}

interface PlatformAdapter {
  notify(input: NotificationInput): Promise<void>
  registerShortcut(input: ShortcutInput): Promise<void>
  openCaptureWindow(): Promise<void>
  copyText(value: string): Promise<void>
}
```

### 4.2 不再直接扩展 localStorage

迁移期间可以保留 `LocalStorageAdapter`，但所有业务代码必须通过 Repository 访问数据：

```text
TaskRepository
NoteRepository
BillRepository
ProjectRepository
ActivityRepository
```

目标实现：

```text
LocalStorageAdapter   # 迁移兼容
IndexedDbAdapter      # Web / Chrome
UtoolsDbAdapter       # uTools
SqliteAdapter         # macOS / Windows / iPad
```

### 4.3 本地优先、同步就绪

所有写入先落本地，再写入变更队列；网络恢复后再同步到服务端。

```text
本地写入 → 生成 Change → 加入 outbox → 后台同步 → 服务端确认
```

每个实体至少具备：`id`、`createdAt`、`updatedAt`、`version`、`deviceId`。

### 4.4 视觉与前端只走一条产品轨道

产品视觉的唯一来源是 `DESIGN.md` 与 `@fastflow/ui`，唯一产品前端是 `apps/web`（React 19）。

- 新界面、新组件、新强调色只进入 `apps/web` 与 `packages/ui`，统一消费 `@fastflow/ui` tokens。
- Windows 桌面端（`apps/desktop`）将在 Phase 1 直接承载 `@fastflow/web`，并与 `exp/tapnow-dock-shell` 的 Rust 双窗壳合轨，实现「常驻侧边迷你 Dock + 全局快捷键呼出 + 失焦自动隐藏」。
- `archive/prototype-v8/` 中的历史原型与 `stitch-taskflow.css` 已归档，仅供交互参考，禁止继续新增产品界面或第二套设计系统。
- `apps/chrome-extension`、`apps/utools`、`apps/mobile`（macOS / iPadOS）当前冻结，禁止在主线稳定前分叉新皮肤或独立业务逻辑。

## 5. 四阶段收敛重构路线图

### Phase 0：止血整理与仓库归位（已完成）

目标：确立唯一干净主干、归档旧原型、消除假门禁、统一产品与架构口径。

- 将本地 TapNow 双窗壳实验代码完整保全至独立实验分支 `exp/tapnow-dock-shell` 并推送远端备份。
- 将 `codex/windows-desktop` 合入 `main` 并清理僵尸平台分支与残留工作树，回归 `main` 单主干。
- 将旧原型三件套、`fastflow-todoist-theme.css` 与 `stitch-taskflow.css` 归档至 `archive/prototype-v8/`；清理 Chrome 扩展误入库 `.zip` 与死代码。
- 统一 `README.md`、`DESIGN.md`、`DEVELOPMENT-PLAN.md`、`docs/PLATFORM-BOUNDARIES.md` 口径。
- 移除虚假 `console.log` 占位脚本，对活跃轨道（`packages/*`、`server/api`、`apps/web`、`apps/desktop`）恢复真实校验门禁，合理隔离冻结端。

### Phase 1：Windows 桌面端与 `@fastflow/web` 合轨（双窗 Dock 壳）

目标：终结原型/React 双轨并行，让 Windows 桌面端直接运行唯一产品前端 `apps/web`。

- 从 `exp/tapnow-dock-shell` 提取并收敛 Rust 双窗壳逻辑（常驻侧边迷你 Dock + 主工作区浮窗 + 全局快捷键呼出 + 失焦自动隐藏）。
- 切换 `apps/desktop` 构建链加载 `@fastflow/web`，移除对 `archive/prototype-v8/` 的过渡构建依赖。
- 打通桌面 SQLite 持久化桥接与 `packages/storage` 抽象，确保桌面与 Web 共享同一数据模型。

### Phase 2：核心业务闭环补齐（强大任务编排 + 小团队财务记账）

目标：在统一的 `apps/web` + `apps/desktop` 上把四大核心能力做到日常可用、数据可靠。

- 补齐闪念、待办、多列看板编排与小团队账本记账（收支、分类、项目维度、月度结余与统计）的完整交互与领域模型。
- 完善离线存储、schema 校验、导入/导出备份恢复，以及覆盖核心流程的单元与 E2E 测试。

### Phase 3：AI 自然语言捕捉、小团队账号与云端同步

目标：升级自然语言意图解析，并打通小团队多设备数据同步与权限边界。

- 将离线规则 Intent Parser 与可选服务端 LLM Parser 接入统一结构化动作确认流。
- 完善 `server/api` 持久化会话、PostgreSQL 仓储、团队工作区成员权限与本地优先 outbox 增量同步。
- 跑稳 Windows 桌面端 + Web 端后，再按实际收益评估是否重启已冻结的 `apps/chrome-extension`、`apps/utools`、`apps/mobile`（macOS / iPadOS）。

---

## 历史参考：早期多平台拆分说明（归档备查）

> 以下章节为早期多平台探索期记录，保留供后续阶段参考；凡与上方「四阶段收敛重构路线图」及冻结策略冲突之处，均以上方收敛方案为准。

### 早期阶段参考：数据层与测试基础

目标：解决数据可靠性和回归风险。

- 实现 Repository 接口。
- 增加 schema 校验和迁移脚本。
- Web 端切换 IndexedDB。
- 建立导出 JSON、导入 JSON、备份和恢复。
- 为捕捉、创建任务、转换任务、拖拽看板、创建账单编写单元测试和 E2E 测试。
- 测试坏数据、重复提交、刷新恢复、空状态和大数据量。

验收标准：核心数据可导出恢复；主要流程有自动化测试；旧原型数据可迁移或明确提示用户。

### Phase 3：AI 捕捉与结构化动作

目标：把“自然语言输入”从规则 Demo 升级为产品核心能力。

处理流程：

```text
用户输入 → Intent Parser → 结构化 JSON → 预览确认 → 执行动作 → 活动记录
```

- 统一动作类型：`create_task`、`create_note`、`create_bill`、`schedule_task`、`convert_note`。
- 所有 AI 输出必须经过 schema 校验。
- 高风险操作必须二次确认。
- 保留规则解析作为离线和失败兜底。
- 记录解析置信度、原始输入和最终动作，方便调试。

验收标准：自然语言能够稳定解析标题、日期、金额、类型、项目和提醒；解析失败时不会产生错误数据。

### Phase 4：账号、云端同步与工作区

目标：让同一用户可以在多个平台使用同一份数据。

- 用户注册、登录、设备注册与内存会话 API 已完成；退出、持久会话与 PostgreSQL 仓储待实现。
- 个人工作区与同步写入成员校验已完成；团队成员、角色和项目权限待实现。
- PostgreSQL 初始数据表和迁移脚本已完成；后续追加版本化迁移。
- 客户端同步协议、变更日志类型、IndexedDB outbox 与重试基础，以及内存同步 push/pull API 已完成；游标和 PostgreSQL 仓储待实现。
- 冲突策略先采用版本号 + 最后写入者；复杂协作再评估 CRDT。
- 云端备份和设备恢复。

验收标准：Web、两个不同浏览器和一个桌面端之间可以同步；断网编辑、恢复联网、冲突和删除都可验证。

### Phase 5：uTools 与 Chrome 发布版

目标：优先发布复用率最高、验证价值最大的两个平台。

uTools：

- 增加 `plugin.json`。
- 实现全局捕捉、动态指令、通知和本地数据库适配。
- 通过 preload 封装系统能力。

Chrome：

- Manifest V3。
- Side Panel 主界面。
- Service Worker 处理快捷键、消息和后台任务。
- Content Script 支持选中文本捕捉。
- 明确权限说明，遵循最小权限原则。

验收标准：两个平台都能安装、登录、捕捉、创建任务、查看同步状态，并可以从商店审核材料中清楚说明权限用途。

### Phase 6：Tauri macOS / Windows

目标：提供真正的桌面应用体验。

- Tauri 2 外壳。
- 全局快捷键和快速捕捉窗口。
- macOS 菜单栏、Windows 系统托盘。
- 系统通知、启动项、窗口记忆和离线启动。
- SQLite 适配器。
- macOS 签名、公证和发布流程。
- Windows PWA 先发布 Microsoft Store；需要深度系统能力后再切换 Tauri + MSIX。

验收标准：应用关闭主窗口后仍能通过快捷键呼出；无网络可用；安装、升级、卸载和数据保留行为明确。

### Phase 7：iPadOS

目标：提供真正适合触控和分屏的 iPad 应用，而不是缩小桌面网页。

- 适配触控、横屏、竖屏和键盘。
- 设计 iPad 多栏布局。
- 支持系统分享面板和文件导入导出。
- 支持离线浏览和编辑。
- 使用 Tauri 2 复用 Web UI；若交互和原生能力要求变高，再将关键页面迁移到 SwiftUI。
- 准备 App Store 隐私、截图、演示账号和审核说明。

验收标准：核心操作不依赖悬浮鼠标状态；触控拖拽、编辑、筛选、分享和离线恢复均通过真机测试。

## 6. 发布顺序

建议顺序：

```text
Web / PWA
  ↓
Chrome 扩展 + uTools
  ↓
macOS / Windows 桌面版
  ↓
iPadOS
```

原因：先验证共享核心和同步，再逐步增加平台专属能力。不要在同步协议尚未稳定前同时开发五个平台。

## 7. 近期执行清单

### 本周

- [x] 建立正式工程目录和 npm workspace 包管理方案。
- [x] 完成 React + TypeScript + Vite 最小启动工程。
- [x] 定义 Task 类型、任务优先级和看板列等基础领域模型。
- [ ] 定义 Note、Bill、Project 领域模型。
- [x] 定义 Storage、Repository、Platform 接口；完成浏览器任务存储适配器。
- [x] 选择 IndexedDB 实现方案，并完成 localStorage 一次性迁移、JSON 导入导出与测试。
- [ ] 为当前原型建立回归截图和核心流程清单。

已交付的最小闭环：共享 `createTask` 用例、任务保存、浏览器刷新恢复、2 个单元测试、全工作区类型检查与生产构建。

### 本月

- [ ] 完成 Web 端核心页面迁移。
- [x] 完成 IndexedDB 和数据迁移。
- [x] 完成导入、导出、备份和恢复。
- [x] 完成核心单元测试；Playwright 测试待 Web 流程稳定后补充。
- [x] 完成离线规则 Intent Parser 第一版；LLM Parser 待服务端接入。
- [ ] 完成 Chrome Side Panel 和 uTools 最小版本。

### 第一季度

- [ ] 完成账号、工作区和同步 API。
- [ ] 完成 macOS / Windows Tauri MVP。
- [ ] 完成离线队列和冲突处理。
- [ ] 完成商店发布材料和自动构建。
- [ ] 开始 iPadOS 触控与多栏适配。

## 8. Definition of Done

任何功能进入“完成”状态，必须同时满足：

- 业务规则位于共享核心，而不是某个平台页面中。
- 有明确的数据模型和错误处理。
- 有至少一个自动化测试或可重复验收步骤。
- 支持离线或明确说明必须联网。
- 不破坏已有数据迁移和导出能力。
- 通过桌面、窄屏和触控至少一种相关平台验证。
- 更新文档、变更日志和发布说明。

## 9. 第一项实际开发任务

第一步不要直接开发 Chrome、uTools 或 Tauri 外壳。先完成：

> 建立 `packages/domain`、`packages/application`、`packages/storage`、`packages/platform`，并把“创建任务”和“保存任务”从原型中迁移出来。

这是整个多平台计划的地基。地基完成后，其余平台主要是 UI 入口和原生能力适配，而不是重复开发 FastFlow。
