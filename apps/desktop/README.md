# FastFlow 桌面端（Tauri 2）

Windows 桌面版承载 FastFlow 的工作区界面，不依赖 Chrome。当前使用系统标题栏和原生窗口控制，内容区铺满窗口；全局快捷键、SQLite 持久化和本地离线状态由 Tauri 宿主提供。

## Windows 构建

先安装 Rust stable、Visual Studio 2022 Build Tools（C++ 工作负载）和 Node.js 22+，然后执行：

```powershell
npm run build --workspace=@fastflow/desktop
cd apps/desktop/src-tauri
npx tauri build --bundles msi
```

构建产物位于 `target/release/bundle/msi/`。SQLite 数据库存储在 Tauri 应用数据目录，文件名为 `fastflow.sqlite3`。

桌面前端的宿主适配样式位于 `apps/desktop/desktop.css`，产品级覆盖层位于 `apps/desktop/stitch-taskflow.css`。两者通过 `scripts/build-desktop-frontend.mjs` 注入，不会改变 Chrome 扩展的原型布局。

`stitch-taskflow.css` 已冻结：只允许修宿主几何或回归，不再新增产品界面或第二套设计系统。新视觉工作进入 `DESIGN.md` 与 `@fastflow/ui`，由 `apps/web` 落地。
