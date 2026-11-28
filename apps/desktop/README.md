# FastFlow 桌面端（Tauri 2 · TapNow 设计方向）

Windows 桌面版采用「**常驻工具条 + 按需呼出**」的双窗口壳：

- `dock` 窗口 —— 54px 常驻工具条：无边框、透明、系统置顶、不进任务栏。可拖动（顶部小横线），位置记忆在应用数据目录 `dock-window.json`，启动时恢复并夹紧到屏幕内。
- `main` 窗口 —— 工作面板：默认隐藏。由 dock 点击、系统级快捷键或托盘唤起，出现在工具条右侧（空间不足时自动翻转到左侧，垂直居中于工具条）。
- 收起方式：再次点击当前入口、`Esc`、点击其他应用（失焦自动收起）、托盘菜单。
- 面板尺寸随视图切换：看板 1180×680，其余 940×640；面板顶栏的「调整大小」按钮在工作区允许范围内放大/还原。
- 设置 → 工作方式：**浅色风格**开关（深/浅两套主题，面板与工具条同步换装，跟随启动恢复）与**字体大小**四档（紧凑 0.9 / 标准 1.0 / 舒适 1.15 / 特大 1.3；面板整体缩放，工具条窗口随缩放等比长大并保持居中）。
- 数据保存在 WebView2 localStorage（两个窗口同源共享），并由 SQLite（应用数据目录 `fastflow.sqlite3` 的 `workspace_state` 表）做版本化备份（`__ffShellVersion: 2`）；上一代应用遗留的数据行会被忽略，并在首次保存时覆盖。
- 托盘图标：左键呼出/收起面板，菜单含「显示 / 隐藏工作区」「退出 FastFlow」。

## 源码结构

| 路径 | 作用 |
| --- | --- |
| `tapnow-concept/` | TapNow 前端唯一来源（tokens / styles / app / collections），同时服务网页概念预览与桌面壳 |
| `native/bridge.js` | 工作面板与 Tauri 宿主的桥：导航令牌路由、localStorage→SQLite 镜像、尺寸指令 |
| `native/dock.js` | 常驻工具条页面：徽标、激活态、唤起命令 |
| `scripts/build-desktop-frontend.mjs` | 组装 `dist/`（`index.html` 工作面板 + `dock.html` 工具条） |
| `src-tauri/src/main.rs` | 双窗口管理、summon/toggle/hide、失焦收起、位置持久化、全局快捷键、托盘 |

## 构建 / 运行

注意：**Tauri 在编译期把 `dist/` 资源打进可执行文件（调试版同样如此）**，因此任何前端文件改动之后都必须重新 `cargo build`，否则运行时仍是旧资源。

```powershell
npm run build --workspace=@fastflow/desktop   # 组装 dist
cd apps/desktop/src-tauri
cargo run                                      # 调试运行
npx tauri build --bundles msi                  # 发布安装包（输出 target/release/bundle/msi/）
```

验收辅助：环境变量 `FASTFLOW_AUTOSHOW=tasks|board|notes|ledger|capture|search|...` 会在启动约 1.2 秒后自动呼出对应入口（用于截图与自动化验证）。

## 快捷键

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl+Shift+Space`（被其他应用占用时自动回退 `Ctrl+Alt+Space`） | 系统级呼出 / 收起工作面板 |
| `N` | 快速记录（面板内） |
| `Ctrl K` | 搜索（面板内） |
| `Alt 1 / 2 / 3 / 4` | 闪念 / 待办 / 看板 / 账本（面板内） |
| `Esc` | 逐层收起弹窗或整个面板 |
