# FastFlow uTools 插件

在 uTools 开发者工具中选择本目录加载。插件只使用 uTools 的 `dbStorage` 保存快速捕捉内容，并在保存时显示系统通知；不读取文件、剪贴板或网络数据。

生产版应将 `apps/web` 的构建产物作为该插件页面，并通过 `preload.js` 暴露的最小能力接口接入共享应用。
