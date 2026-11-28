# FastFlow Windows 桌面端（Tauri 2）

Windows 桌面端是 FastFlow 的核心活跃交付轨道，服务于产品北极星：**小团队使用 + 桌面随时呼出/随时隐藏 + 强大任务编排 + 小团队财务管理记账**。

## 交互方向与合轨计划

- **默认桌面交互形态**：**常驻侧边迷你 Dock + 全局快捷键呼出 + 失焦自动隐藏**。
- **Phase 0（当前）**：保留过渡前端构建脚本（临时引用 `archive/prototype-v8/`）以确保主干 `main` 可编译、可验证。
- **Phase 1（合轨）**：结合实验分支 `exp/tapnow-dock-shell` 中的 Rust 双窗 Dock 壳能力，将桌面端前端切换至唯一产品前端 `@fastflow/web`（React 19 + `@fastflow/ui` + `DESIGN.md` tokens），彻底移除旧原型依赖。

## Windows 构建与检查

需要 Rust stable、Visual Studio 2022 Build Tools（C++ 工作负载）与 Node.js 22+：

```powershell
npm run typecheck --workspace=@fastflow/desktop
npm run build --workspace=@fastflow/desktop
npm run check:rust --workspace=@fastflow/desktop
cd apps/desktop/src-tauri
npx tauri build --bundles msi
```

构建产物位于 `target/release/bundle/msi/`。SQLite 数据库存储在 Tauri 应用数据目录，文件名为 `fastflow.sqlite3`。

## 样式边界

- 宿主窗口适配样式位于 `apps/desktop/desktop.css`。
- 旧覆盖层 `stitch-taskflow.css` 已归档至 `archive/prototype-v8/stitch-taskflow.css`（已退出产品主线，不再新增功能或皮肤）。
- 所有产品级界面与视觉迭代统一进入 `DESIGN.md`、`@fastflow/ui` 与 `apps/web`。
