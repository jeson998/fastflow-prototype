# 快流 FastFlow

PC 优先的效率工具高保真交互原型：用快捷键呼出窗口，用一句话接住信息，再流向闪念、待办、看板或账本。

> **当前状态：已定稿的浏览器原型（FastFlow v8，schemaVersion 12）**
>
> 可完整体验核心流程；不是可安装的桌面应用，也没有真实后端同步。

> 工程化迁移已启动：新的 React + TypeScript 基础工程位于 `apps/web`，原型仍是当前功能与视觉基线。

## 如何打开

无需构建，直接打开：

```text
snapdo-prototype-v4.html
```

建议使用本地静态服务，避免浏览器对 `file://` 的限制：

```bash
python -m http.server 8080
```

然后访问 `http://localhost:8080/snapdo-prototype-v4.html`。

## 工程化 Web 基础版

需要 Node.js 22+。首次安装依赖后启动：

```bash
npm install
npm run dev
```

基础版目前已完成“创建任务 → 浏览器本地保存 → 重启后恢复”的最小闭环。验证命令：

```bash
npm test
npm run typecheck
npm run build
npm run lint
```

## 保留文件

| 路径                            | 说明                                 |
| ------------------------------- | ------------------------------------ |
| `snapdo-prototype-v4.html`      | 主原型入口                           |
| `fastflow-v8.js`                | 交互逻辑、数据模型与本地持久化       |
| `fastflow-v8.css`               | 视觉样式与响应式布局                 |
| `assets/fastflow-voice-orb.png` | 语音球静态资源                       |
| `SPEC.md`                       | 产品规格与验收标准                   |
| `DESIGN.md`                     | 设计系统与视觉规则                   |
| `ARCHIVE.md`                    | 历史产物清单与 Git 恢复说明          |
| `DEVELOPMENT-PLAN.md`           | 多平台工程化迁移计划与里程碑         |
| `apps/web`                      | React + TypeScript + Vite Web 基础版 |
| `packages/*`                    | 共享领域、业务、存储与平台接口       |

## 已实现范围

- 浮窗壳、浅色/深色主题、拖拽缩放
- 闪念、待办、看板、账本四个核心视图及其联动
- 标签与优先级颜色关联、预算与统计、语音球、快捷键演示
- 设置页中的模块、成员、项目、导入导出与本地存储

## 原型边界

当前仍未包含 Electron/Tauri 桌面壳、系统级全局快捷键、真实网络同步、鉴权、系统通知、构建流水线和正式 TypeScript 工程拆分。详情与验收标准见 `SPEC.md`。

## 快捷键

`Ctrl + Shift + Space` 显示/隐藏浮窗；`Ctrl + Alt + Space` 呼出语音球；`Ctrl / Alt + 1–4` 切换四个视图；`Ctrl + K` 搜索；`Ctrl + ,` 设置；`Enter` 提交；`Esc` 按层级关闭。

历史设计稿、截图和旧原型已从工作区清理，清单及恢复方式见 `ARCHIVE.md`。
