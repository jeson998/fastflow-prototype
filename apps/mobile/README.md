# FastFlow iPadOS / macOS 移动外壳（已冻结）

> **状态：已冻结（Frozen）**。本端已从默认构建与检查门禁中隔离，待 Windows 桌面端（`apps/desktop`）与 Web 主线（`apps/web`）稳定后再评估重启。

iPadOS 复用 Web UI 和同一套 IndexedDB/同步协议。由于 iOS 构建、签名与真机验证只能在 macOS + Xcode 上完成，本仓库将其作为平台交付清单，而不是在 Windows 上伪造可发布产物。

准备步骤：在 macOS 上使用 Tauri 2 Mobile 初始化本目录的 iOS 外壳，将 `apps/web` 设为前端产物；启用安全区、横竖屏、键盘焦点、文件导入导出与分享表单；最后用真实 iPad 验证离线创建、网络恢复同步和触控操作。
