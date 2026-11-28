# FastFlow uTools 插件（已冻结）

> **状态：已冻结（Frozen）**。本端已从默认构建与检查门禁中隔离，待 Windows 桌面端（`apps/desktop`）与 Web 主线（`apps/web`）稳定后再评估重启。

在 uTools 开发者工具中选择本目录加载。插件只使用 uTools 的 `dbStorage` 保存快速捕捉内容，并在保存时显示系统通知；不读取文件、剪贴板或网络数据。

生产版应将 `apps/web` 的构建产物作为该插件页面，并通过 `preload.js` 暴露的最小能力接口接入共享应用。
