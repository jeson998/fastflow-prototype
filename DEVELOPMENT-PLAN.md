# FastFlow 多平台开发计划

> 目标：将当前 FastFlow 高保真原型，逐步演进为可安装、可离线、可同步、可发布到多个平台的效率工具。

## 当前实施状态（2026-07-29）

- 已完成：TypeScript monorepo、React/Vite Web 应用壳、IndexedDB 迁移/备份、任务/闪念/账单基础流程、账号与本地优先同步基础、Chrome/uTools/Tauri/PWA 外壳、单元测试与 CI 流程。
- 进行中：完整原型交互迁移、可持久会话、团队权限、真实设备同步验证、SQLite 适配器与原生外壳构建。
- 需外部权限/环境：macOS 签名与公证、MSIX 签名、iPad 真机验证、Chrome/uTools/App Store 商店账号与最终上架。

## 1. 项目目标

FastFlow 的核心不是再做一个 Todo 或 Kanban，而是提供一条统一的信息流：

```text
自然语言捕捉 → 意图理解 → 闪念 / 任务 / 看板 / 账本 → 执行与回顾
```

目标发布平台：

1. uTools 插件市场
2. Chrome 扩展商店
3. macOS 应用
4. Microsoft Store
5. iPadOS 应用

核心策略：一个共享的 TypeScript 业务核心、一个主要 Web UI、多个平台适配层。平台差异只放在外壳和能力适配器中，不能复制业务逻辑。

## 2. 当前基线

当前仓库是一个功能丰富的静态原型：

- [snapdo-prototype-v4.html](./snapdo-prototype-v4.html)：约 3500 行，包含主要页面和交互。
- [fastflow-v8.js](./fastflow-v8.js)：约 2000 行，包含状态、渲染、事件和业务逻辑。
- [fastflow-v8.css](./fastflow-v8.css)：集中式样式文件。
- [SPEC.md](./SPEC.md)：已有数据模型、功能范围和演进方向。
- [DESIGN.md](./DESIGN.md)：已有视觉和交互设计原则。
- 当前持久化主要依赖 `localStorage`，尚无正式工程化构建、测试、账号和同步服务。

原型文件继续保留，作为迁移期间的视觉和交互基准，不直接作为未来生产代码继续扩展。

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

### 4.4 视觉只走一条产品轨道

当前工作基线是桌面宿主（`apps/desktop`，预览 `http://localhost:8081/`）。

- 新界面、新强调色、布局调整先进入 `apps/desktop/stitch-taskflow.css`。
- `apps/web` 与裸浏览器原型暂时停更视觉，避免再长出第二套皮。
- `@fastflow/ui` 仍作为桌面定稿后的 token 提取目标，而不是当前改界面的入口。
- 原型 JS/HTML 只修桌面宿主需要的行为，不在 `fastflow-v8.css` 另开一套皮肤。

## 5. 分阶段开发计划

### Phase 0：基线冻结与工程准备

目标：让当前原型成为可对照、可回退的基线。

- 冻结当前视觉版本和主要交互。
- 标记 `snapdo-prototype-v4.html` 为原型基线。
- 统一产品命名为 FastFlow，清理 SnapDo 的用户可见残留。
- 建立 Git 分支和版本策略：`main`、`develop`、`feature/*`。
- 建立问题清单和验收清单。

验收标准：原型可正常打开；迁移前后核心流程有截图或录屏对照；任何迁移都可以回到原型版本。

### Phase 1：Web 工程化迁移

目标：从单文件原型变成可维护的正式前端。

- 创建 Vite + React + TypeScript 项目。
- 设置 TypeScript strict、ESLint、Prettier。
- 拆分 App Shell、导航、捕捉、闪念、Todo、Kanban、Ledger、Settings。
- 先迁移共享样式和设计 Token，再迁移页面。
- 建立领域类型，不允许继续使用无约束的大型 `S` 对象。
- 将所有 localStorage 访问收敛到 Storage 层。

验收标准：核心页面可运行；功能与原型一致；生产代码不再依赖单个 3500 行 HTML 文件。

### Phase 2：数据层与测试基础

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
