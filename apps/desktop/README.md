# FastFlow 桌面端（Tauri 2）

Windows 桌面版直接承载 FastFlow 原型界面，不依赖 Chrome。窗口无浏览器地址栏和标签页，使用自绘标题栏、原生窗口控制、全局快捷键和 SQLite。

## Windows 构建

先安装 Rust stable、Visual Studio 2022 Build Tools（C++ 工作负载）和 Node.js 22+，然后在 `apps/desktop/src-tauri` 目录执行：

```powershell
npx tauri build --bundles msi
```

构建产物位于 `target/release/bundle/msi/`。SQLite 数据库保存于 Tauri 的应用数据目录，文件名为 `fastflow.sqlite3`。

当前已验证的本地产物：`FastFlow_0.1.0_x64_en-US.msi`。
