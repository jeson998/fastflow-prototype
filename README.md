# 快流 FastFlow

面向小团队的桌面优先效率工具：一条统一信息流串联 **闪念 → 待办 → 看板 → 账本**。

## 产品北极星

- **小团队使用**：聚焦小团队日常协作，工作区、成员与项目边界清晰。
- **桌面随时呼出 / 随时隐藏**：Windows 桌面端默认形态为**常驻侧边迷你 Dock + 全局快捷键呼出 + 失焦自动隐藏**，不打断当前工作流。
- **强大任务编排**：自然语言捕捉进入闪念，一键流向待办与多列看板，支持优先级、项目、负责人与连续溯源。
- **小团队财务管理记账**：内置账本视图，记录收支明细、分类与项目成本，支持月度结余与统计复盘。

## 仓库与工程主线

- **唯一开发主干**：`main`（采用短周期特性分支合入 `main`，不再维护长期平台分支）。
- **唯一产品前端**：`apps/web`（React 19 + TypeScript + Vite + `@fastflow/ui` + `DESIGN.md` 13 个 WCAG AA 双主题 Token，Warm Paper / Warm Graphite 默认跟随系统）。
- **Windows 桌面端（活跃轨道）**：`apps/desktop`（Tauri 2 + Rust + 单一 `rusqlite (bundled)` 直连本地 `fastflow.sqlite3`）。采用原生双窗形态（`52px` 侧边常驻 Dock `4px` 窄边 + `0px` 直角主面板禁用 Win11 DWM 圆角 + 8 向缩边 + 全局快捷键随呼随隐），完整持久化全部任务/看板/闪念/账单/项目/成员/同步队列与会话。
- **共享核心与服务端（活跃轨道）**：`packages/*`（领域模型、业务用例、SQLite/IndexedDB 双引擎存储抽象、outbox/cursor/tombstone 同步协议、AI 自然语言解析、`@fastflow/ui`）与 `server/api`（Fastify TypeScript API + 内存/PostgreSQL 仓储）。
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

| 路径                          | 状态     | 说明                                                                   |
| ----------------------------- | -------- | ---------------------------------------------------------------------- |
| `apps/web`                    | 活跃主线 | 唯一产品前端（React 19 + `@fastflow/ui` + SQLite/IndexedDB 自适应）    |
| `apps/desktop`                | 活跃主线 | Windows Tauri 2 原生双窗桌面宿主（`rusqlite` 直连 `fastflow.sqlite3`） |
| `packages/*`                  | 活跃主线 | 共享领域、用例、存储、同步、AI 解析、平台抽象与设计 Token              |
| `server/api`                  | 活跃主线 | 认证、工作区共享、同步 API（`/sync/push` `/sync/pull`）与 PG 迁移      |
| `apps/chrome-extension`       | 已冻结   | Chrome 扩展壳，待 Windows 桌面 + Web 跑稳后再评估重启                  |
| `apps/utools`                 | 已冻结   | uTools 插件壳，待 Windows 桌面 + Web 跑稳后再评估重启                  |
| `apps/mobile`                 | 已冻结   | macOS / iPadOS 移动壳配置，待 Windows 桌面 + Web 跑稳后再评估重启      |
| `archive/prototype-v8/`       | 已归档   | 历史 v8 原型与旧皮肤，仅供交互参考                                     |
| `DESIGN.md`                   | 核心规范 | 唯一视觉与交互设计系统（13 Token / 双窗几何 / 顶栏导航 / 看板泳道）    |
| `DEVELOPMENT-PLAN.md`         | 核心规范 | 四阶段收敛重构与演进路线图                                             |
| `docs/PLATFORM-BOUNDARIES.md` | 核心规范 | 单主干策略与各平台目录边界                                             |
| `SPEC.md`                     | 参考规格 | 产品功能规格与历史验收基线                                             |
| `ARCHIVE.md`                  | 参考记录 | 更早历史设计稿与 Git 恢复说明                                          |
