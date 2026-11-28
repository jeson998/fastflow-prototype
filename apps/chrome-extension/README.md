# FastFlow Chrome 扩展（已冻结）

> **状态：已冻结（Frozen）**。本端已从默认构建与检查门禁中隔离，待 Windows 桌面端（`apps/desktop`）与 Web 主线（`apps/web`）稳定后再评估重启。如需手动运行历史原型打包，可执行 `npm run build:frozen --workspace=@fastflow/chrome-extension`。

在 Chrome 的 `chrome://extensions` 启用开发者模式后，选择“加载已解压的扩展程序”，并选择本目录。

权限最小化原则：Side Panel 展示捕捉界面；`storage` 保存用户创建的捕捉；`contextMenus` 和内容脚本只在用户主动选中文本时提供“发送到 FastFlow”的入口。发布前请按根目录的 `docs/RELEASE-CHECKLIST.md` 补齐 PNG 图标、截图和隐私政策。
