# FastFlow 发布检查清单

## 通用

- [ ] 在生产 API 使用 PostgreSQL 仓储、HTTPS、持久会话和密钥管理；内存 API 只用于本地开发。
- [ ] 执行 `npm run lint && npm test && npm run typecheck && npm run build`。
- [ ] 验证断网创建、重新联网后的同步、JSON 备份恢复和退出登录。
- [ ] 生成最终版本号、变更日志、隐私政策、支持邮箱与应用图标的 PNG 尺寸集。

## Chrome Web Store

- [ ] 从 `apps/chrome-extension` 打包 ZIP；载入解压扩展完成手工回归。
- [ ] 准备 128×128 PNG 图标、商店截图、宣传图与隐私政策 URL。
- [ ] 权限说明：`sidePanel` 用于展示 FastFlow；`storage` 保存本地捕捉；`contextMenus` 与内容脚本仅用于将用户主动选中的文字送入捕捉框。

## uTools

- [ ] 使用 uTools 开发者工具加载 `apps/utools`，测试文本命令和保存通知。
- [ ] 按 uTools 平台要求补齐图标、介绍、版本说明与隐私政策。

## macOS / Microsoft Store

- [ ] 在对应系统安装 Rust 和 Tauri 2 CLI 后构建 `apps/desktop`。
- [ ] macOS：完成 Apple 签名、公证与 dmg 验证。
- [ ] Windows：优先提交安装后的 PWA；如使用 Tauri，再制作和签名 MSIX。

## iPadOS

- [ ] 在 macOS + Xcode 上初始化 `apps/mobile` 的 Tauri iOS 外壳并使用真机测试。
- [ ] 验证触控、横竖屏、键盘、分享、文件导入导出及离线同步。
- [ ] 准备 App Store 隐私标签、截图、演示账号和审核说明。
