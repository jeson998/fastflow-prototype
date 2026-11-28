# FastFlow v8 历史原型归档（只读参考）

本目录归档了 FastFlow 早期单文件浏览器原型与冻结过渡皮肤：

- `snapdo-prototype-v4.html`：早期单文件原型主入口
- `fastflow-v8.js`：早期原型状态与交互逻辑
- `fastflow-v8.css`：早期原型基础样式
- `fastflow-todoist-theme.css`：早期原型过渡主题样式
- `stitch-taskflow.css`：早期 Tauri 桌面宿主冻结视觉覆盖层

## 状态说明

**仅供交互参考，已退出产品主线。**

- 禁止继续向本目录新增业务功能、界面或新视觉规范。
- 唯一产品前端主线位于 `apps/web`（React 19 + `@fastflow/ui` + 根目录 `DESIGN.md` tokens）。
- Phase 0 阶段，`scripts/build-desktop-frontend.mjs` 仍临时引用本目录以保持现有桌面壳可编译；该过渡引用将在 Phase 1（Windows 桌面端与 `@fastflow/web` 合轨）中彻底移除。
