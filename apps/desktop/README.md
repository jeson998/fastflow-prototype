# FastFlow 桌面端（Tauri 2）

Windows 桌面端直接承载 FastFlow 原型界面，不依赖 Chrome。窗口保留标准的 Windows 标题栏与边框；应用内容不再额外套一层浏览器或扩展容器。SQLite 数据库保存在 Tauri 应用数据目录，文件名为 `fastflow.sqlite3`。

## Windows 构建

安装 Rust stable、Visual Studio 2022 Build Tools（C++ 工作负载）和 Node.js 22+ 后，在仓库根目录执行：

```powershell
npm run build:windows
```

MSI 位于 `apps/desktop/src-tauri/target/release/bundle/msi/`。前端原型资源可以单独通过以下命令准备：

```powershell
npm run build --workspace=@fastflow/desktop
```
