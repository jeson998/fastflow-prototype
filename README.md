# 快流 FastFlow

PC 优先的浮窗效率工具原型：用快捷键呼出窗口，用一句话接住信息，再流向闪念、待办、看板或账本。

> **当前状态：高保真交互原型（v8）**  
> 可在浏览器中完整体验核心流程；不是可安装的桌面应用，也没有真实后端同步。

---

## 产品定位

- **捕捉先于分类**：先记下来，再决定去向
- **四项核心能力**：闪念 · 待办 · 看板 · 账本（可独立启停）
- **Todo 与看板双向联动**：同一任务对象，不同视图
- **本地优先**：原型用 `localStorage` 持久化；正式版计划本地优先 + 团队实时同步

正式中文名：**快流**；英文名：**FastFlow**（历史名 SnapDo 仅保留在部分文件名中）。

---

## 如何打开

无需构建，直接用浏览器打开主原型：

```text
snapdo-prototype-v4.html
```

建议用本地静态服务打开（避免部分浏览器对 `file://` 的限制），例如：

```bash
# Python
python -m http.server 8080

# 然后访问
# http://localhost:8080/snapdo-prototype-v4.html
```

### 常用快捷键（页面内生效）

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl + Shift + Space` | 显示 / 隐藏主浮窗 |
| `Ctrl + Alt + Space` | 独立呼出语音球 |
| `Ctrl / Alt + 1–4` | 切换闪念 / 待办 / 看板 / 账本 |
| `Ctrl + K` | 全局搜索 |
| `Ctrl + ,` | 设置 |
| `Enter` | 提交到当前能力 |
| `Shift + Enter` | 任意页快速捕捉为闪念 |
| `Esc` | 按层级关闭（菜单 → 详情 → 抽屉 → 设置/输入 → 浮窗） |

> 原型快捷键只在当前浏览器标签页生效，不是系统级全局热键。

---

## 仓库结构

| 路径 | 说明 |
| --- | --- |
| `snapdo-prototype-v4.html` | **主原型入口**（Obsidian Atelier 视觉 + FastFlow v8 能力） |
| `fastflow-v8.js` | v8 增强逻辑（搜索、日历、预算、语音球、看板拖拽等） |
| `fastflow-v8.css` | v8 样式 |
| `assets/` | 语音球等静态资源 |
| `SPEC.md` | 产品规格与已实现范围（基线文档） |
| `DESIGN.md` | 设计系统（Flowline / 编辑式语言） |
| `STITCH-BRIEF.md` | Stitch 设计生成 brief |
| `design-qa.md` | 设计 QA 结论与证据索引 |
| `design-qa-*.png` | 设计对照与实现截图证据 |
| `audit-current-gap/` | 当前界面审计截图 |
| `snapdo-flowline-prototype.html` | 较早的 Flowline 方向原型 |
| `snapdo-prototype-v4-original.html` | v4 早期备份 |
| `.stitch/` / `.stitch-v4-premium/` | Stitch 设计产物与变体 |

本地存储键（v4 高级版 / v8）：`snapdo-v4-obsidian-atelier-v1`

---

## 当前基线（已实现）

- 浮窗壳、浅色/深色主题、拖拽缩放
- 闪念：筛选、置顶、流转到待办/看板/账本、标签与归档
- Todo：今天 / 收件箱 / 全部，子任务、评论、送看板
- Kanban：可配置列、拖拽排序、WIP、筛选、待排期抽屉
- 账本：自然语言金额识别、个人账/项目账、汇总与预算相关能力
- 设置：模块启停、成员/项目、导入导出、模拟同步文案
- 桌面捕捉层：左侧状态轨 + 右下角语音球（浏览器内演示）

### 明确未完成（不要当成品能力宣传）

- Electron / Tauri 等桌面壳与**系统级**全局快捷键
- 真实网络同步、鉴权、冲突处理
- 系统通知、开机自启、托盘
- 自动化测试、构建与 CI
- 正式 TypeScript 工程拆分

详情与验收标准见 `SPEC.md`。

---

## 设计与 QA

- 视觉方向：暖纸色工作面、炭黑字色、单一陶土红信号色；避免通用后台 KPI 墙
- 设计规则：`DESIGN.md`
- 最近一轮 Design QA（语音球 / 状态轨 / 看板拖拽 / 响应式）：`design-qa.md` → **passed**

---

## 下一步建议（未开始）

1. 收敛命名与视觉（SnapDo / FastFlow / 版本号统一）
2. 拆分工程：模块化 HTML/CSS/JS 或迁入正式前端栈
3. 桌面壳：系统热键、托盘、独立语音捕捉窗
4. 同步协议与数据 schema 校验 / 迁移
5. 核心路径自动化测试

---

## 版本

- 原型版本：`v0.8.0-proto`（schemaVersion 8）
- 文档基线日期：以 `SPEC.md` / `design-qa.md` 为准
