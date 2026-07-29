# FastFlow 原型归档

归档时间：2026-07-29
清理前基线：`de5d342`（Baseline: FastFlow v8 high-fidelity prototype and product docs）

本文件记录本次定稿前的设计过程与历史产物。运行原型只保留当前入口及其依赖；历史文件没有复制到工作区，仍可从 Git 基线恢复。

## 当前定稿保留内容

- `snapdo-prototype-v4.html`：浏览器入口
- `fastflow-v8.js`、`fastflow-v8.css`：运行逻辑与样式
- `assets/fastflow-voice-orb.png`：语音球运行资源
- `README.md`、`SPEC.md`、`DESIGN.md`：使用说明、产品规格、设计系统

## 历史原型

- `snapdo-flowline-prototype.html`：较早的 Flowline 方向原型
- `snapdo-prototype-v4-original.html`：v4 早期备份

## 设计过程与视觉 QA

- `STITCH-BRIEF.md`：Stitch 设计生成 brief
- `.stitch/`、`.stitch-v4-premium/`：设计生成项目、变体与中间截图
- `design-qa.md`：历史 QA 报告
- `audit-current-gap/`：界面审计截图
- 根目录 `design-qa-*.png`、`.qa-*.png`：各轮对照、响应式和交互截图
- `assets/fastflow-voice-orb-source.png`：语音球原始大图；运行时只需要压缩后的 PNG

## 临时与工具产物

- `.playwright-cli/`：浏览器检查快照、日志和截图
- `output/playwright/`：浏览器输出目录
- `.workbuddy/`：本地协作工具状态，不属于产品

## 恢复方式

历史文件可从清理前基线恢复，例如：

```bash
git show de5d342:snapdo-flowline-prototype.html > snapdo-flowline-prototype.html
```

完整历史仍由 Git 保留；本次定稿提交可通过 `git log --follow ARCHIVE.md` 查询。
