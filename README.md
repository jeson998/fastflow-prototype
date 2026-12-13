# 快流 FastFlow `v0.3.1`（人机协同研发管理控制台 · 多轮沟通与原生 MCP 直连）

面向小团队与 VibeCoding Agent 协同的桌面优先工作台：在无损保留 `v0.2.0`「3 秒轻巧心流」底座（圆角胶囊 6 钮 Dock + Spotlight 极速捕捉 + 闪念 + 三级克制智能记账）与 `v0.3.0` 全环节智能编排中台的基础上，`v0.3.1` 正式落地 **连续多轮问答楼层 + 写码中途挂起保分支续写 + 多轮交付增量对比 + 零依赖原生 MCP 直连桥**。

## `v0.3.1` 新增能力

- **连续多轮问答楼层（`clarificationThread`）与写码中途检查点（`checkpoint`）**：Agent 可在探路（`preflight`）或写码中途任意阶段（`mid_coding`）随时调用 `POST /agent/v1/tasks/:id/ask` 发起第 1/2/3...N 轮追问，自动保存 `workBranch` / `worktreePath` / `completedSummary` 检查点并释放租约实现 0-Token 等待；**严格不扣除 `retryCount` 失败熔断额度**，后台 Reaper 绝不误回收待拍板任务。
- **人类三合一拍板回复 & 防失忆提示词引擎**：抽屉支持「快捷选项 + 自由文字补充 + 纯自由打字」三合一回复；新增 `{{clarification_history}}` 与 `{{rejection_history}}` 两个一级提示词变量，即便后台自定义提示词未显式填写占位符，派单简报也会自动安全附带前序问答、分支检查点与历史打回批注。
- **多轮交付历史与增量修改对照（`deliveryHistory` + `changesSinceLastReject`）**：交付单自动递增版次（第 1/2/3 版）并归档历史；抽屉第 2/3 版交付反馈单置顶清爽高亮 `本轮增量修改`，前序问答与历史交付默认折叠收起不占首屏高度。
- **零依赖原生 MCP 服务桥（`scripts/fastflow-mcp.mjs`）**：纯 Node.js 22 标准库实现，自动兼容 `Content-Length` 与 NDJSON 双分帧 JSON-RPC 2.0，暴露 6 个研发协作 MCP 工具（`fastflow_poll_tasks` / `fastflow_claim_task` / `fastflow_preflight_handshake` / `fastflow_ask_human` / `fastflow_report_progress` / `fastflow_submit_delivery`），严守 `ff_ag_` 财务四重物理隔离；Agent 名册弹窗支持一键复制 CLI 命令与 MCP 配置 JSON。

## `v0.3.0` 核心能力

- **全环节后台可编辑编排中台（Orchestration Studio）**：页头一键打开「编排配置」，支持可视化编辑全部 **6 大编排环节（5 档模型槽位）**——`需求分级与智能拆单`、`派单与 30s 探路握手`、`主力硬核工程编码`、`前端与交互审美精修`、`高速轻量冲刺与升档`、`异构交叉审查`。每个环节的 Provider、Base URL、API Key（掩码保存且永不下发 Agent）、Model ID、推理强度、失败自动升档目标、异构交叉审查策略以及带 `{{变量}}` 的系统/任务细节提示词（含实时渲染预览与一键恢复出厂默认）均可自由编辑并持久化。
- **代码感知分级智能拆单 & 预览确认卡**：S 级单模块直通不乱拆；M/L 级需求按「契约先行 + `writeScope` 写范围重叠自动加 `blockedBy` 串行锁 + 自动区分真人/Agent」生成 DAG，经「智能拆单预览确认卡」增删微调后一键排入看板。
- **双模同构 `/agent/v1/*` 协议 & 财务四重物理隔离**：Fastify 云端 API 与 Tauri Rust 本机 `127.0.0.1` 回环服务提供 100% 同构的 `poll / claim / preflight / progress / heartbeat / ask / deliver / release / rules` 协议（含 0-Token 增量游标、原子 CAS 锁、20 分钟租约 Reaper、项目并发阀、3 轮自动熔断、五段式进度脉冲、心跳秒级捎带人类「中途叮嘱」与 Tauri 毫秒级热刷新）；`ff_ag_` 凭证严格与财务账本、票据、预算和后台 LLM `apiKey` 四重物理隔离。
- **10 秒人类复核控制台**：看板升级为 `待领取 | 处理中 | 待复核 | 已完成` + `[需求池]` + `[待拍板]`；抽屉首屏按状态置顶「交付反馈单」「待拍板卡」或「执行脉搏与中途叮嘱」，打回修改可一键勾选「沉淀为该项目长期规范」自动注入下一轮派单 Prompt，验收通过自动解锁下游 DAG 任务。
- **零依赖 Agent CLI**：内置 `scripts/fastflow-agent.mjs`（零第三方依赖），支持 Orca / Claude Code / Codex 一行命令巡检领单交付。

## 继承与保留的 `v0.2.0` 底座

- **3 秒轻巧心流**：圆角胶囊 6 钮侧边 Dock（`52 × ~288px`）+ 独立 `Spotlight` 极速捕捉浮条（`Ctrl+Shift+Space`）+ **默认稳态绝不失焦误藏的主工作面板**。
- **克制、可开关的智能记账**：默认 **0ms 本地离线快判引擎**，**AI 多模态识图开关默认关闭 (`OFF`)**，所有记账 100% 经「待确认预览卡」确认后入账；任意界面支持 `Ctrl+V` 贴图 / 拖图 / 选图，WebP 压缩 + SHA-256 去重。

## 仓库与工程主线

- **唯一开发主干**：`main`（采用短周期特性分支合入 `main`，不再维护长期平台分支）。
- **唯一产品前端**：`apps/web`（React 19 + TypeScript + Vite + `@fastflow/ui` + `DESIGN.md` 13 个 WCAG AA 双主题 Token，Warm Paper / Warm Graphite 默认跟随系统，单行 `48px` 页头，零常驻底栏）。
- **Windows 桌面端（活跃轨道）**：`apps/desktop`（Tauri 2 + Rust + 单一 `rusqlite (bundled)` 直连本地 `fastflow.sqlite3`）。采用原生三窗形态（`84 × 328` 透明圆角胶囊 Dock + `940 × 640 / 1180 × 680` 稳态主面板 + `580 × 420` 透明 Spotlight 极速捕捉浮条含 `dirty` 防丢保护），完整持久化实体、同步队列与 SHA-256 票据凭证。
- **共享核心与服务端（活跃轨道）**：`packages/*`（领域模型、业务用例、SQLite/IndexedDB 双引擎存储抽象、outbox/cursor/tombstone 同步协议、0ms 本地解析与可开关混合 VLM 解析器、`@fastflow/ui`）与 `server/api`（Fastify TypeScript API + 内存/PostgreSQL 仓储 + `POST /ai/parse-ledger` 共享代理接口）。
- **当前冻结端**：`apps/chrome-extension`、`apps/utools`、`apps/mobile`（macOS / iPadOS）已明确冻结，不纳入默认构建与检查门禁，待 Windows 桌面端 + Web 端跑稳后再评估重启。
- **历史原型归档**：旧版单文件原型（FastFlow v8）与冻结皮肤已归档至 `archive/prototype-v8/`，仅供交互参考，已退出产品主线。

## 快速开始

需要 Node.js 22+（如需编译桌面端 Rust 壳与 Windows 安装包，另需 Rust stable 与 Visual Studio Build Tools C++ 工作负载）：

```bash
npm install
npm run dev
```

启动本地团队云同步 API（默认监听 `http://127.0.0.1:8787`，可在左下角同步面板配置并一键测试连接）：

```bash
npm run dev --workspace=@fastflow/api
```

常用验证与桌面端打包命令（全部针对活跃轨道执行真实校验）：

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run test:e2e
npm run check:desktop-rust
```

构建 Windows `.msi` 安装包与原生 `fastflow.exe`：

```bash
npm run build --workspace=@fastflow/desktop
cd apps/desktop/src-tauri && npx tauri build --bundles msi
```

## 目录总览

| 路径                                | 状态     | 说明                                                                   |
| ----------------------------------- | -------- | ---------------------------------------------------------------------- |
| `apps/web`                          | 活跃主线 | 唯一产品前端（React 19 + `@fastflow/ui` + SQLite/IndexedDB 自适应）    |
| `apps/desktop`                      | 活跃主线 | Windows Tauri 2 原生双窗桌面宿主（`rusqlite` 直连 `fastflow.sqlite3`） |
| `packages/*`                        | 活跃主线 | 共享领域、用例、存储、同步、AI 解析、平台抽象与设计 Token              |
| `server/api`                        | 活跃主线 | 认证、工作区共享、同步 API（`/sync/push` `/sync/pull`）与 PG 迁移      |
| `apps/chrome-extension`             | 已冻结   | Chrome 扩展壳，待 Windows 桌面 + Web 跑稳后再评估重启                  |
| `apps/utools`                       | 已冻结   | uTools 插件壳，待 Windows 桌面 + Web 跑稳后再评估重启                  |
| `apps/mobile`                       | 已冻结   | macOS / iPadOS 移动壳配置，待 Windows 桌面 + Web 跑稳后再评估重启      |
| `archive/prototype-v8/`             | 已归档   | 历史 v8 原型与旧皮肤，仅供交互参考                                     |
| `scripts/fastflow-agent.mjs`        | 活跃主线 | 零依赖 Agent 巡检与协作 CLI（支持多轮 `ask` 检查点与增量 `deliver`）   |
| `scripts/fastflow-mcp.mjs`          | 活跃主线 | 零依赖原生 MCP stdio 直连桥（6 工具 + 双分帧兼容 + 财务物理隔离）      |
| `docs/DESIGN-V0.3.0-DEV-CONSOLE.md` | 核心规范 | `v0.3.0` 人机协同研发控制台与全环节可编辑编排中台权威设计文档          |
| `DESIGN.md`                         | 核心规范 | 唯一视觉与交互设计系统（13 Token / 三窗几何 / 单行页头 / 研发控制台）  |
| `DEVELOPMENT-PLAN.md`               | 核心规范 | 四阶段收敛重构与演进路线图                                             |
| `docs/PLATFORM-BOUNDARIES.md`       | 核心规范 | 单主干策略与各平台目录边界                                             |
| `SPEC.md`                           | 参考规格 | 产品功能规格与历史验收基线                                             |
| `ARCHIVE.md`                        | 参考记录 | 更早历史设计稿与 Git 恢复说明                                          |
