# 快流 FastFlow `v0.2.0`（轻巧回归版）

面向小团队的桌面优先效率工具：一条统一信息流串联 **极速捕捉 → 待办 → 看板 → 账本 → 闪念**。

## 产品北极星

- **3 秒轻巧心流**：圆角胶囊 6 钮侧边 Dock（`52 × ~288px`）+ 独立 `Spotlight` 极速捕捉浮条（`Ctrl+Shift+Space`）+ **默认稳态绝不失焦误藏的主工作面板**（切微信、看发票、截图、拖图稳如泰山）。
- **克制、可开关的智能记账**：默认 **0ms 本地离线快判引擎**（支持口语省位数字、相对日期与模糊成员/项目匹配），**AI 多模态识图/语义开关默认关闭 (`OFF`)**，按需一键开启（支持 Qwen-VL / Gemini Flash / GPT-4o-mini / Ollama / 服务端代理）；**所有记账入口 100% 先进入强制「待确认预览卡」**，绝不静默误写正式账本。
- **反 ERP 极简团队看板**：默认平铺 4 列 + 顶部团队头像负载与拖放转派栏（Drop-to-Assign）+ 待排期一键直派悬浮托盘 + 两行黄金卡片（原地改派/原地简评/一键推进）+ 7 天轻日历「本周」视图（废除臃肿 14 天甘特图）。
- **随时贴图留凭**：任意界面支持 `Ctrl+V` 贴图 / 拖图 / 选图，客户端自动 WebP 压缩 + SHA-256 去重，桌面端存 `<app_data_dir>/receipts/`，Web 端存独立 IndexedDB `receipt_blobs`。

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
