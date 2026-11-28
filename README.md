# 快流 FastFlow

面向小团队的桌面优先效率工具：一条统一信息流串联 **闪念 → 待办 → 看板 → 账本**。

## 产品北极星

- **小团队使用**：聚焦小团队日常协作，工作区、成员与项目边界清晰。
- **桌面随时呼出 / 随时隐藏**：Windows 桌面端默认形态为**常驻侧边迷你 Dock + 全局快捷键呼出 + 失焦自动隐藏**，不打断当前工作流。
- **强大任务编排**：自然语言捕捉进入闪念，一键流向待办与多列看板，支持优先级、项目、负责人与连续溯源。
- **小团队财务管理记账**：内置账本视图，记录收支明细、分类与项目成本，支持月度结余与统计复盘。

## 仓库与工程主线

- **唯一开发主干**：`main`（采用短周期特性分支合入 `main`，不再维护长期平台分支）。
- **唯一产品前端**：`apps/web`（React 19 + TypeScript + Vite + `@fastflow/ui` + `DESIGN.md` tokens）。
- **Windows 桌面端（活跃轨道）**：`apps/desktop`（Tauri 2 + Rust + SQLite）。Phase 0 期间保留过渡构建脚本确保可编译；Phase 1 将结合实验分支 `exp/tapnow-dock-shell` 的 Rust 双窗壳能力与 `@fastflow/web` 正式合轨。
- **共享核心与服务端（活跃轨道）**：`packages/*`（领域模型、业务用例、存储抽象、同步协议、AI 解析、`@fastflow/ui`）与 `server/api`（TypeScript API + PostgreSQL）。
- **当前冻结端**：`apps/chrome-extension`、`apps/utools`、`apps/mobile`（macOS / iPadOS）已明确冻结，不纳入默认构建与检查门禁，待 Windows 桌面端 + Web 端跑稳后再评估重启。
- **历史原型归档**：旧版单文件原型（FastFlow v8）与冻结皮肤已归档至 `archive/prototype-v8/`，仅供交互参考，已退出产品主线。

## 快速开始

需要 Node.js 22+（如需编译桌面端 Rust 壳，另需 Rust stable 与 Visual Studio Build Tools C++ 工作负载）：

```bash
npm install
npm run dev
```

常用验证命令（全部针对活跃轨道执行真实校验）：

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run check:desktop-rust
```

## 目录总览

| 路径                          | 状态     | 说明                                                                 |
| ----------------------------- | -------- | -------------------------------------------------------------------- |
| `apps/web`                    | 活跃主线 | 唯一产品前端（React 19 + `@fastflow/ui` + `DESIGN.md` tokens）       |
| `apps/desktop`                | 活跃主线 | Windows Tauri 2 桌面宿主（Phase 1 合轨 `@fastflow/web` 与双窗 Dock） |
| `packages/*`                  | 活跃主线 | 共享领域、用例、存储、同步、AI 解析、平台抽象与设计 Token            |
| `server/api`                  | 活跃主线 | 认证、工作区、同步 API 与 PostgreSQL 迁移                            |
| `apps/chrome-extension`       | 已冻结   | Chrome 扩展壳，待 Windows 桌面 + Web 跑稳后再评估重启                |
| `apps/utools`                 | 已冻结   | uTools 插件壳，待 Windows 桌面 + Web 跑稳后再评估重启                |
| `apps/mobile`                 | 已冻结   | macOS / iPadOS 移动壳配置，待 Windows 桌面 + Web 跑稳后再评估重启    |
| `archive/prototype-v8/`       | 已归档   | 历史 v8 原型与旧皮肤，仅供交互参考                                   |
| `DESIGN.md`                   | 核心规范 | 唯一视觉与交互设计系统                                               |
| `DEVELOPMENT-PLAN.md`         | 核心规范 | 四阶段收敛重构与演进路线图                                           |
| `docs/PLATFORM-BOUNDARIES.md` | 核心规范 | 单主干策略与各平台目录边界                                           |
| `SPEC.md`                     | 参考规格 | 产品功能规格与历史验收基线                                           |
| `ARCHIVE.md`                  | 参考记录 | 更早历史设计稿与 Git 恢复说明                                        |
