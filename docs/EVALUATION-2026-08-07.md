# FastFlow 项目全面评估报告

- 评估日期：2026-08-07
- 评估范围：`D:\code\todo-kanban` 全仓库（含动态验证）
- 当前分支：`codex/windows-desktop`（7 次提交，基于 main）
- 工作区状态：**10 个已修改文件 + 6 个未跟踪文件未提交**（净 +369/−478 行）
- 前序评估：`docs/EVALUATION-2026-08-06.md` 与 `docs/PROJECT-EVALUATION-2026-08-06.md`（两份同日重复报告，建议合并后删除其一）

---

## 1. 项目概览

**快流 FastFlow**：PC 优先的效率工具，核心链路是"自然语言捕捉 → 意图理解 → 闪念 / 待办 / 看板 / 账本 → 执行与回顾"，目标是本地优先 + 云端同步的多端产品。当前处于**高保真浏览器原型 → 工程化多端产品**的迁移中段。

**架构形态**：npm workspaces monorepo

```
apps/      web(React 19+Vite 6) · desktop(Tauri 2+Rust+SQLite) · chrome-extension(MV3) · utools · mobile(占位)
packages/  domain · application · storage · sync · ai · platform
server/    api(Fastify 5+PostgreSQL 17+Zod) · migrations(2 个 SQL)
tests/     e2e(Playwright，1 个用例)
```

**代码规模**（约 179 个跟踪文件）：

| 部分                                       | 规模                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 原型三件套（根目录）                       | `snapdo-prototype-v4.html` 3,686 行 + `fastflow-v8.js` 2,092 行 + `fastflow-v8.css` 903 行 ≈ **6,700 行单文件** |
| 工程化 TS 核心（packages+server+apps/web） | ≈ 3,700 行                                                                                                      |
| Rust（desktop 壳）                         | `main.rs` 106 行 + Cargo.lock                                                                                   |

原型体量仍大于全部工程化代码之和，且仍是 desktop 与 chrome-extension 的运行时 UI 来源。

---

## 2. 动态验证结果（2026-08-07 本机实测）

| 验证项              | 结果                      | 说明                                                                                                                                                       |
| ------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` | ✅ 通过                   | application/domain/platform/storage/sync/api 均 tsc 通过；**但 chrome-extension/desktop/mobile/utools 的 typecheck 是 `console.log` 占位脚本，实际未检查** |
| `npm run lint`      | ✅ 通过                   | ESLint 零报错                                                                                                                                              |
| `npm test`          | ✅ **30 通过 / 1 跳过**   | ai 9 + application 6 + storage(IDB) 9 + sync 3 + api 3；跳过项为 Postgres 集成测试（本地无 `DATABASE_URL`）                                                |
| `npm run build`     | ✅ 通过                   | 全 workspace 构建成功（utools/mobile 为占位输出）                                                                                                          |
| `npm run test:e2e`  | ❌ **失败（回归未修复）** | `tests/e2e/web.spec.ts` 创建 "E2E task" 后断言可见，5s 超时，元素未出现                                                                                    |

**P0 确认**：昨日评估标记的 E2E 回归**今天仍然失败**。根因未变——工作区未提交的 `capture-parser.ts`(v1→v2) + `app.tsx` 改动引入了"低置信度需人工确认"流程（`needsConfirmation` → 必须点"确认此分类"才创建任务），而 E2E 测试未适配该交互。**当前工作区改动一旦合入，CI 必红。**

---

## 3. 各模块评估

### 3.1 packages/domain ✅ 干净

纯类型定义（Task/Note/Bill/Project），零依赖，平台无关。缺口：只有类型没有领域不变量（如完成态与看板列的联动约束未表达）。

### 3.2 packages/application ⚠️ 偏薄

仅 3 个用例（createTask/createNote/createBill）。**高频业务规则（Todo↔Kanban 完成态同步、闪念转任务、moveTask）全部内联在 `apps/web/src/app.tsx`**，违反 DEVELOPMENT-PLAN.md §4.1 "业务核心不得依赖平台"的硬规则。

### 3.3 packages/storage ✅ 全项目最成熟

三套适配器：localStorage（迁移兼容）、IndexedDB（含一次性迁移 + outbox）、SQLite（`SqliteDriver` 接口）。另有 `browser-sync-state.ts`（tombstone + 版本号冲突解决）与 `workspace-transfer.ts`（JSON 导入导出）。缺口：`sqlite-repositories.ts` 与 `workspace-transfer.ts` **零测试**，且 sqlite 适配器**未接线**（desktop 用的是自己的整库快照桥）。

### 3.4 packages/sync ✅ 形态正确

outbox 推送 + 游标拉取 + 版本号/最后写入者冲突策略，生产级骨架。仅 3 个测试，断网恢复/并发冲突等边界未覆盖。

### 3.5 packages/platform ❌ 形同虚设

仅 14 行接口 + 浏览器剪贴板实现，**无任何引用**（死包）。DEVELOPMENT-PLAN.md 规划的快捷键/通知/窗口能力接口全部未抽象，Tauri 能力直接硬编码在 `main.rs`。

### 3.6 packages/ai ✅ 有实质内容

离线规则式中文捕捉解析器（v2）：NFKC 归一化、中文数字金额、`#project`/`@assignee`/`!priority`/`^due` 元数据、多子句切分、置信度评分，9 个测试。符合 Phase 3 "规则解析作为离线兜底"的规划；LLM Parser 待服务端接入。

### 3.7 apps/web ⚠️ 架构扁平

`app.tsx` 单文件 601 行，useState 管全部状态，无组件拆分、无 store、无路由、无 UI 测试。功能已覆盖：注册/登录/登出、捕捉+意图预览+二次确认、任务 CRUD、5 列看板、闪念转任务、账本、JSON 导入导出、outbox 同步。未达 Phase 1 "拆分 App Shell/导航/各视图"的验收标准。

### 3.8 server/api ✅ 扎实，但安全模块裸奔

- 优点：scrypt+随机盐+timingSafeEqual；token 只存 SHA-256 摘要；30 天会话；Zod 全量入参校验；RBAC 四角色；push 幂等去重 + 成员/设备归属校验；pull 用 `(accepted_at, id)` 游标分页。
- 缺口：**`auth.ts` 零直接测试**；无限流/防暴力破解；无邮箱验证/密码重置；`payload` 为 `z.unknown()` 不按 entityType 校验结构；CORS 全开；`logger: false` 无审计日志。

### 3.9 其他 apps

| App              | 状态          | 说明                                                                                                                                                        |
| ---------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| desktop          | ✅ 真实但双轨 | Tauri 2 壳打包**旧原型**（非 React 版），localStorage 快照桥接 SQLite；rusqlite 与 tauri-plugin-sql 两套 SQLite 通路并存；**无同步、数据模型与 web 版分离** |
| chrome-extension | ✅ 真实（小） | MV3，popup 同样由原型 HTML 构建；`sidepanel.js/html` 是死代码（未在 manifest 声明、构建脚本不拷贝）；**5 个版本 zip（~620KB）被提交进 git**                 |
| utools           | ⚠️ 最小       | plugin.json + 13 行 preload，仅 dbStorage 适配                                                                                                              |
| mobile           | ❌ 占位       | 仅 package.json + tauri.conf.json，无源码                                                                                                                   |

---

## 4. 测试覆盖矩阵

| 模块                               | 测试数 | 覆盖质量                  |
| ---------------------------------- | ------ | ------------------------- |
| packages/ai                        | 9      | ✅ 充分                   |
| packages/application               | 6      | ⚠️ 仅 happy path          |
| packages/storage (IDB)             | 9      | ✅ 充分                   |
| packages/storage (sqlite/transfer) | 0      | ❌ 空白                   |
| packages/sync                      | 3      | ⚠️ 仅 happy path          |
| server/api (app)                   | 3      | ⚠️ 仅 in-memory           |
| server/api (**auth**)              | 0      | ❌ **安全关键模块无测试** |
| apps/web (UI)                      | 0      | ❌                        |
| tests/e2e                          | 1      | ❌ **当前失败（回归）**   |

覆盖严重不均：核心同步/存储有保护，安全模块与 UI 裸奔，唯一的 E2E 是红的。

---

## 5. CI/CD

单工作流 `.github/workflows/ci.yml`（ubuntu-latest，Node 22，Postgres 17.5 服务容器）：lint → format:check → test → typecheck → build → e2e。

缺口：

- **Postgres 集成测试在 CI 仍被跳过**（起了服务但未注入 `DATABASE_URL`）——最容易补上的一块短板。
- 无 Windows runner（当前分支恰恰是 windows-desktop，Tauri 构建未在 CI 验证）。
- 无 release/发布工作流，无矩阵构建。
- 4/5 app 的 typecheck/build 是占位脚本，**CI 绿灯不代表这些端可交付**。

---

## 6. 关键问题清单（按严重度）

### 🔴 P0

1. **E2E 回归未修复**（两日连续验证失败）：未提交的确认流程改动与测试脱节，合入即红。

### 🟠 P1

2. **工作区脏且改动跨域**：10 改 + 6 未跟踪，横跨 web/AI/desktop/原型/构建脚本 5 个领域，无法单 commit 归组；`git diff` 中可见乱码字符需确认是控制台编码还是文件损坏。
3. **多端"外壳化"**：desktop/extension 运行时仍是旧原型，与 React 版双轨并行、数据模型分离、desktop 无同步——两套 UI 已开始漂移（desktop 有 stitch-taskflow.css，web 有全新 styles.css）。
4. **占位质量门禁**：4/5 app 的 typecheck/build 为 `console.log`，CI 绿灯失真。

### 🟡 P2

5. **业务逻辑泄漏到 UI 层**：moveTask/convertNoteToTask/完成态同步内联在 app.tsx，违反自定的架构硬规则。
6. **服务端待补**：限流、payload 按 entityType 校验、CORS 白名单、审计日志、tombstone 版本策略。
7. **测试缺口**：auth.ts 零测试、UI 零测试、sqlite/transfer 零测试、E2E 仅 1 条且红。
8. **SPEC 与实现差距大**：SPEC.md（58KB）描述的 v8 功能（预算、日历、重复任务、甘特图、12 语言、团队账本……）在工程化版中仅实现基础 CRUD + 同步。

### ⚪ P3

9. 版本号不统一（root 0.1.0 / extension 0.1.4 / desktop 0.1.1）。
10. 仓库卫生：5 个扩展 zip 入库、desktop 多余 iOS/Android 图标、根目录存在 `fastflow-todoist-theme.css` 等零散文件、两份重复的 08-06 评估报告未跟踪。
11. `packages/platform` 整个包无引用（死代码）。

---

## 7. 优势总结

1. **架构地基正确**：六边形核心（domain → ports → adapters）+ monorepo，依赖方向干净。
2. **存储与同步层已达生产形态**：三套存储适配器 + outbox/游标协议 + tombstone 冲突解决。
3. **后端安全实现规范**：密码学与 token 处理选择正确。
4. **CI 链路完整**：lint/format/test/typecheck/build/e2e + Postgres 服务，在同类个人项目中少见。
5. **文档体系上乘且诚实**：SPEC/DESIGN/计划/审计/发布清单齐备，且如实标注未完成项。
6. **AI 捕捉解析有实质内容**：中文规则解析 + 置信度 + 9 个测试，离线兜底已就位。
7. **原型基线保留完好**：迁移有视觉/交互对照基准。

---

## 8. 总体评分

| 维度       | 评分 | 说明                                               |
| ---------- | ---- | -------------------------------------------------- |
| 架构设计   | 8/10 | 方向正确，platform 抽象滞后、业务逻辑泄漏扣分      |
| 代码质量   | 7/10 | 核心 TS 干净；web 单文件 600 行、占位脚本失真      |
| 测试覆盖   | 5/10 | 30 单测集中在 3 个包；安全/UI/适配器空白；E2E 红   |
| 工程化     | 7/10 | CI 完整但缺 Windows runner 与发布流；绿灯部分失真  |
| 文档       | 9/10 | 极详尽且诚实，与实现有进度偏差                     |
| 产品完成度 | 4/10 | 原型功能丰富，工程化版仅基础 CRUD+同步，迁移路径长 |
| 安全       | 7/10 | 实现规范但零测试、缺限流                           |

**综合：6.7/10** — 地基扎实、方向正确、迁移进度尚处早期的项目。核心 Web 闭环 + API + 同步骨架真实可用；问题集中在**合入纪律**（脏工作区 + E2E 回归）与**多端落地**（外壳化 + 双轨 UI）两端。

---

## 9. 下一步行动建议（按优先级）

### P0（立即）

1. **修复 E2E**：让 `web.spec.ts` 适配确认流程（填写后点击"确认此分类"），或让无特征短文本默认直通；跑全量验证恢复绿。
2. **拆分提交工作区改动**：按 AI v2 / web 交互 / desktop 壳 / 原型修复分批提交；确认 diff 乱码是否为真实编码损坏；`opencode.jsonc` 入 gitignore。
3. **合并两份 08-06 评估报告**，保留一份并纳入跟踪。

### P1（本周）

4. **补 `auth.ts` 单元测试**（hash/verify/token 摘要/盐随机性）——安全模块必须有回归保护。
5. **CI 注入 `DATABASE_URL`** 让 Postgres 集成测试真正跑起来。
6. **修复占位 typecheck/build 脚本**：要么真做，要么从门禁中剔除，不许绿灯说谎。
7. **业务逻辑下沉**：把 moveTask / toggleComplete / convertNoteToTask 抽为 application 用例并补测试。

### P2（本月）

8. 拆分 `app.tsx`（App Shell/导航/捕捉/闪念/Todo/Kanban/Ledger/Settings），引入轻量 store。
9. desktop 的 SQLite 桥收敛到 `packages/storage/sqlite-repositories.ts`，停用双 SQLite 通路；明确 desktop 的数据模型与同步策略（接共享核心 or 明确为离线单机版）。
10. 服务端补限流 + payload 判别联合校验 + CORS 白名单。
11. CI 加 Windows runner 验证 Tauri 构建；E2E 增加"登录+同步"与"导入导出"用例。

### P3（季度）

12. 建立 SPEC→实现的功能迁移追踪矩阵，防止文档与代码继续脱节。
13. 清理分支策略（8 个 codex/* 分支去留）与死代码（platform 包、sidepanel、扩展 zip）。
14. 统一版本号与发布工作流（Tauri 签名/公证/MSIX）。
