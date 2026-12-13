# FastFlow `v0.3.0` 人机协同研发管理控制台 & 全环节智能编排中台设计文档

> **文档状态**：Architecture & Engineering Design Specification（老板已拍板定稿 · 唯一权威实施基线）  
> **适用仓库**：`D:/code/todo-kanban`（基线版本 `v0.2.0` @ `76426ba` → 升级目标 `v0.3.0`）  
> **核心拍板原则**：控制面轻巧克制、执行面外置解耦；UI 100% 面向人类决策、后台 100% 自动防呆兜底；**全环节提示词（含拆单提示词与各阶段细节提示词）及每个环节选用的模型均支持后台可视化自由编辑与持久化**；财务账本与 Agent 权限四重物理隔离。

---

## 目录

1. [战略定位与系统边界（快流中台 vs 外部 Agent 执行沙箱）](#1-战略定位与系统边界快流中台-vs-外部-agent-执行沙箱)
2. [核心总览：「人类可见层（Visible）」vs「底层不可见自动机制（Invisible）」全景对照矩阵](#2-核心总览人类可见层visiblevs底层不可见自动机制invisible全景对照矩阵)
3. [状态机与端到端无人化流转时序](#3-状态机与端到端无人化流转时序)
4. [领域模型与存储层增量 Schema 设计](#4-领域模型与存储层增量-schema-设计)
5. [双模同构 Agent 协议与 API / CLI 规范](#5-双模同构-agent-协议与-api--cli-规范)
6. [前端（`apps/web`）组件级改造清单与极简视觉约束](#6-前端appsweb组件级改造清单与极简视觉约束)
7. [安全性、权限边界与防翻车护栏](#7-安全性权限边界与防翻车护栏)
8. [四大智能编排核心机制 & 全环节后台可编辑中台（Orchestration Studio）](#8-四大智能编排核心机制--全环节后台可编辑中台orchestration-studio)
9. [`v0.3.0` 分步实施计划（5 个原子 Commit）与自动化验收矩阵](#9-v030-分步实施计划5-个原子-commit与自动化验收矩阵)

---

## 1. 战略定位与系统边界（快流中台 vs 外部 Agent 执行沙箱）

### 1.1 核心定位：Control Plane 与 Execution Plane 彻底解耦

FastFlow `v0.3.0` 的目标，是将现有面向小团队的轻量桌面临时效率工作台，升级为**「人机协同研发管理控制台 + 准无人化任务流转中台」**。人类负责最核心的两端——**提需求（含拆解与拍板）**与**复核验收**（同时支持真人员工像以前一样自由领单、写代码、交反馈）；外部 VibeCoding Agent（Orca / Claude Code / Codex / OpenCode 等）负责中间的**定时巡检、原子领单、隔离写码、自测质检与结构化交付**。

为了守住 `v0.2.0` 的「3 秒轻巧心流」底座，架构上必须严格划分**控制面（Control Plane）**与**执行面（Execution Plane）**：

```mermaid
flowchart LR
  subgraph CP["控制面 Control Plane · FastFlow v0.3.0 本体（被动、轻巧、权威账本）"]
    direction TB
    UI["桌面 / Web UI（100% 面向人类）<br/>待办 · 看板 · 账本 · 闪念"]
    DB["权威状态账本<br/>Desktop SQLite WAL / Server PostgreSQL"]
    BUS["双模同构 Agent 协议网关<br/>Desktop 127.0.0.1 HTTP / Server /agent/v1/*"]
    MECH["9 大不可见自动机制<br/>游标 · CAS锁 · 租约回收 · 并发阀 · DAG · 熔断 · 门禁校验 · 规范沉淀 · Outbox热同步"]
    UI <--> DB
    BUS <--> MECH
    MECH <--> DB
  end

  subgraph EP["执行面 Execution Plane · 外部 Agent 沙箱（可拔插、隔离、无状态）"]
    direction TB
    SENTINEL["0-Token 巡检哨兵<br/>每 10s 调 GET /agent/v1/poll（<2ms）"]
    WT["Git Worktree 隔离沙箱<br/>Orca / Claude Code / Codex Worker"]
    GATE["确定性门禁 & 独立 Gatekeeper Reviewer<br/>typecheck / test / build / 独立审 Diff"]
    SENTINEL -->|"仅在有增量任务时唤醒"| WT
    WT --> GATE
    GATE -->|"提交 Delivery Receipt"| BUS
  end

  SENTINEL <-->|"Bearer ff_ag_..."| BUS
```

### 1.2 为什么 FastFlow 本体坚持「轻巧被动」，绝不内嵌 Agent 运行器？

| 维度               | 若内嵌 Agent 运行器到 Tauri/Web（反模式）                                  | 控制面/执行面解耦（FastFlow `v0.3.0` 架构）                                              |
| :----------------- | :------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| **安装包与内存**   | 需打包 Node/Python/PTY/模型 SDK，内存飙升至 1GB+，违背常驻桌面胶囊工具定位 | Tauri 本体仅增加一个 ~200 行 Rust `127.0.0.1` 回环路由模块，零外部运行时依赖             |
| **工具生态绑定**   | 写死某一家模型或 CLI，Claude Code / Codex / Orca 升级即失效                | 暴露标准 `/agent/v1/*` HTTP + `fastflow-agent` 零依赖 CLI，任何编排器 5 分钟可接入       |
| **崩溃隔离与安全** | Agent 跑单测或执行坏命令可能把主窗口/账本进程拖死                          | Agent 在独立 Git Worktree 沙箱与外部进程运行；即便崩溃，FastFlow 20 分钟租约到期自动回收 |
| **UI 纯净度**      | 容易滑向“流式终端日志 + Token 仪表盘 + 几十个参数滑块”的 AI 监控大屏       | UI 只展示**人类需要拍板和验收的结果**，技术噪音彻底沉入后台与外部日志链接                |

### 1.3 与现有 `v0.2.0` 四大视图及桌面底座的融合关系

`v0.3.0` **100% 无损继承 `v0.2.0` 的视觉底座与交互资产**：

1. **三窗原生壳零破坏**：
   - `dock` 窗（`84 × 328px` 透明窗包裹 `52 × ~288px` 全圆角胶囊）**严格维持 6 钮**（`+` | `待办 · 看板 · 账本 · 闪念` | `头像`），绝不增加第 7 钮；仅复用 `hasLedgerDot` 同款轻角标语义，当看板存在 `待复核` 或 `待拍板` 任务时，在 `看板` 图标右上角亮起克制的陶土/琥珀小圆点。
   - `capture` Spotlight 窗（`580 × 420px` + `dirty` 防丢保护）保持原样，人类随时 `Ctrl+Shift+Space` 录入需求（支持 `#项目 @前端Agent` 直接落入研发项目待领取列）。
   - `main` 稳态主面板（`auto_hide_on_blur = false`、`48px` 单行页头、内容区占比 ≥ 88%、Warm Paper / Warm Graphite 13 枚 WCAG AA Token）保持原样。
2. **四大视图边界清晰、各司其职**：
   - **待办（`TasksView`）**：仍服务于个人与小团队的“今天 / 本周 / 收件箱 / 全部”轻清单视角；任务底层 `column` 枚举零改动，Agent 执行中的任务在待办里自然显示负责人与状态，不引入额外噪音。
   - **看板（`KanbanView`）**：成为**人机协同研发主战场**。沿用默认平铺 4 列 + 左上角悬浮托盘 + 顶部团队头像负载/拖放转派栏 + 右侧详情抽屉，升级为「待领取 → 处理中 → 待复核 → 已完成」+ `[需求池 N]` + `[待拍板 N]` + 抽屉首屏置顶「交付反馈单 / 拍板卡」。
   - **账本（`LedgerView` / `BillStagingModal`）**：完全保留 `v0.2.0` 三级克制智能记账（默认关闭 VLM + 强制左图右单预览确认卡 + 财务 RBAC），并在协议与存储层对 Agent Token **物理隔离**（第 7 章详述）。
   - **闪念（`NotesView`）**：保持灵感捕捉与「闪念 → 任务 / 账单」一键转化溯源能力；转化出的研发任务可直接进入看板 `需求池` 或 `待领取`，让 Agent 自动接手实现。

---

## 2. 核心总览：「人类可见层（Visible）」vs「底层不可见自动机制（Invisible）」全景对照矩阵

> 本章是 `v0.3.0` 产品与工程落地的核心分水岭：**凡是人类不需要操心的调度、并发、锁、重试、超时与数据同步，100% 沉入不可见后台机制；凡是人类需要一眼看清并 10 秒做决定的信息，以极简克制的语义呈现在 UI 上。**

### 2.1 全景对照矩阵

| 业务环节                  | 【人类可见层 · UI Visible】（看得到、点得到）                                                                                            | 【不可见内部自动机制层 · Invisible Mechanics】（后台全自动、零打扰）                                                                                              |
| :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. 提需求与建单**       | Spotlight / 顶栏自然语言输入 / 看板快建；需求进入 `[需求池 N]` 或 `待领取`；可在项目配置中设置默认分单策略（人机皆可/指定Agent/仅真人）  | 落盘时自动写入递增游标事件 `task_created` / `task_queued`；校验 `blockedByIds` DAG 无环；触发 `fastflow_outbox` 同步                                              |
| **2. 寻单与派单**         | **完全无感**（无需人工点“触发 Agent”）；真人员工仍可随时拖拽卡片到某人/某 Agent 头像（Drop-to-Assign）或点“我来接手”                     | **机制 1（0-Token 增量游标轮询）**：外部哨兵每 10s 查一次 `<2ms`，零 LLM 消耗；**机制 4（同仓并发限流阀）**自动过滤达到并发上限的项目                             |
| **3. 领单执行**           | 卡片自动从 `待领取` 滑入 `处理中`，脚注仅显示 1 枚紧凑信号（如 `前端Agent · 8m`）                                                        | **机制 2（原子 CAS 认领锁）**防双 Agent 或人机并发撞单；**机制 3（租约 20m TTL + 心跳续期）**后台静默维持租约；**机制 9** 本地写盘毫秒级推送 Tauri 事件热刷新看板 |
| **4. 依赖阻塞与解锁**     | 卡片仅在被阻塞时显示已有锁链角标（如 `Link2 1`）                                                                                         | **机制 5（前置依赖 DAG 自动解锁）**：上游进入 `已完成` 时后台自动扫描所有下游，前置全清零时自动推入游标唤醒流                                                     |
| **5. 异常崩溃 / 死循环**  | 平时无感；仅当连续 3 轮失败熔断或 Agent 提出歧义问题时，左上角 `[待拍板 N]` 亮起琥珀计数，卡片附 `待拍板` 信号                           | **机制 3（僵尸单自动回收 Reaper）**超时 20m 自动释放回 `待领取`；**机制 6（`maxAutoRetries=3` 熔断器）**自动锁定 `agentClaimable=false` 止损                      |
| **6. 交付与门禁验收**     | 卡片自动移入 `待复核`；抽屉首屏置顶「交付反馈单」（摘要、Commit/PR/分支、门禁结果、独立 Reviewer 结论），配 `[验收通过]` 与 `[打回修改]` | **机制 7（门禁证据校验与风险分级路由）**：校验确定性 Exit Code / 测试通过数 / Reviewer 结论；低风险且项目开启自动放行时直接归档 `已完成`                          |
| **7. 打回修复与规范进化** | 人类输入简短批注，可选勾选 `[沉淀为该项目长期规范]`，点 `[打回修改]` 后 2 秒关闭抽屉                                                     | 卡片自动回到 `待领取`（标记 `changes_requested` + 轮次 +1）并唤醒 Agent；**机制 8（规范沉淀队列）**持久化规则，下次领单自动注入上下文并支持写回 `AGENTS.md`       |
| **8. 团队协同与历史追溯** | 抽屉底部展示人类可读的「流转审计时间线」；其他真人员工设备自动同步最新状态                                                               | **机制 9（双模同构数据总线）**：本地回环写 SQLite 的同时原子写入 `fastflow_outbox`，联网时自动推送 `server/api` PostgreSQL，成员端自动拉取合并                    |

---

### 2.2 【人类可见层 · UI Visible】详细规格

#### V1. 看板四列主战场 + 异常焦点入口（`KanbanView` + `app.tsx` 页头控件）

- **四列平铺主战场**（沿用 `BOARD_COLUMNS` 的底层枚举，零迁移成本）：
  1. `待领取`（底层 `column: "week"`）：已排入研发队列、等待 Agent 或真人员工认领的任务；对非研发类个人项目仍自然承载本周待办语义。
  2. `处理中`（底层 `column: "doing"`）：真人或 Agent 正在推进的任务；WIP 超限时沿用静默超限提示。
  3. `待复核`（底层 `column: "review"`，**人类核心工作区**）：已提交结构化交付反馈单、等待人类 10 秒验收通过或打回的任务。
  4. `已完成`（底层 `column: "done"`, `completed: true`）：验收通过或低风险自动放行归档的任务。
- **左上角两个轻量焦点入口**（整合在单行 `48px` 页头 `headerControls` 中）：
  - **`[需求池 N]`**：复用并重命名现有的 `待排期` 悬浮托盘（`backlogOpen`），保持“不挤窄主看板列 + 回车快塞 + 一键点头像指派移入待领取”。
  - **`[待拍板 N]`**：仅当存在 `needs_decision`（歧义反问）或 `circuit_broken`（3 轮熔断）任务时展示克制的琥珀色计数胶囊（`N === 0` 时静默隐藏，**零视觉占位**）。点击滑出轻量悬浮托盘 `DecisionQueueTray`，逐条展示问题摘要，点击直接定位到任务抽屉首屏拍板卡。

#### V2. 项目研发上下文配置（Project Dev Profile）

在项目筛选下拉菜单每行右侧增加一个克制的 `Settings2`（`13px`）微按钮（以及“新建项目”入口），点击打开轻量模态框 `ProjectProfileModal`（宽 `460px`，无滚动溢屏），仅暴露 7 项人类真正关心的配置：

1. **本地仓库路径（`repoPath`）**：如 `D:/code/todo-kanban`（本机 Agent 建 Worktree 的根目录）。
2. **GitHub / Git 仓库地址（`repoUrl`）**：用于前端将 Commit SHA / 分支 / PR 自动渲染为可点击链接。
3. **默认主分支（`defaultBranch`）**：默认 `main`。
4. **确定性验收命令（`verifyCommand`）**：如 `npm run typecheck && npm run test`，作为门禁基线注入 Agent 上下文。
5. **默认分单策略（`dispatchPolicy`）**：三选一分段器——`人机皆可`（默认）/ `指定 Agent` / `仅真人`。
6. **同仓最大并发数（`maxConcurrency`）**：步进器 `1 ~ 4`（默认 `1`，推荐 1~2 防合并冲突）。
7. **低风险放行策略（`riskAutoApprovePolicy`）**：二选一开关——`全部需人类复核`（默认安全态）/ `低风险且门禁全绿自动归档`。
8. **折叠区「项目长期规范（`projectRules`）」**：列出从历史打回中沉淀的规则条文，支持人类删改与复制/同步提示。

#### V3. 人机同构成员与 Agent 名册管理

- **顶部头像负载栏（`ff-team-avatar-bar`）**：真人员工与已启用的 Agent **同构并列展示**（保持单行紧凑）。Agent 头像右下角带一枚极简的 `Bot` 微标（`10px` 轮廓，不用发光/渐变），一眼区分人机。拖卡片到真人头像 = 指派给真人；拖卡片到 Agent 头像 = 指定由该 Agent 优先认领。
- **成员与 Agent 名册入口**：收口在头像设置弹层（`SyncPopover`）内新增一行入口 **`成员与 Agent 名册 →`**，点击打开 `AgentRosterModal`：
  - **成员列表**：区分 `真人员工 (human)` 与 `VibeCoding Agent (agent)`。
  - **Agent 配置项**：名称（如 `前端Agent`、`全栈Agent`）、单字简称（如 `前`）、专长标签（如 `react, css, e2e`）、启用/暂停开关（暂停后巡检接口立刻不再向其派单）。
  - **零门槛一键接入区**：点击 `[生成 Token]` 一次性展示 `ff_ag_...` 明文（仅此一次，落库仅存 SHA-256 哈希），并提供**一键复制「10 行标准接入 Prompt / CLI 命令」**（自动填好当前本地 `127.0.0.1:<port>` 或云端 `apiUrl` 与 Token 占位说明）。

#### V4. 卡片极简信息密度（严守 `~76px` 两行黄金法则）

严守 `DESIGN.md` 第 5 节两行卡片纪律（卡片视觉高度控制在 `72~78px`，禁止变成信息墙）。每张卡片第一行为任务标题（最多 2 行截断），第二行为脚注栏（左：项目点 + **至多 1 枚最高优先级动态状态信号**；右：负责人头像 + Hover 微动作）。不同状态下仅展示**唯一最关键的人类信号**（全部使用 `lucide-react` `12px` 图标 + 中文短词，**严禁使用装饰性 Emoji**）：

| 任务状态优先级（从高到低取第 1 条）      | 脚注紧凑信号示例（Lucide 图标 + 短文案）                   | 语义色 Token     |
| :--------------------------------------- | :--------------------------------------------------------- | :--------------- |
| 1. 熔断挂起（`circuit_broken`）          | `[AlertTriangle]` `3轮失败待拍板`                          | `--ff-negative`  |
| 2. 歧义提问（`needs_decision`）          | `[HelpCircle]` `待拍板`                                    | `--ff-warning`   |
| 3. 门禁全绿待复核（`submitted_review`）  | `[CheckCircle2]` `门禁全绿` / `待复核`                     | `--ff-positive`  |
| 4. 人类打回再修（`changes_requested`）   | `[CornerUpLeft]` `打回第2轮`                               | `--ff-warning`   |
| 5. Agent 处理中（`in_progress` + agent） | `[Zap]` `8m`（已持续分钟，非毫秒倒计时）                   | `--ff-accent`    |
| 6. 前置阻塞（未完成前置 > 0）            | `[Link2]` `1`（复用 `v0.2.0` 现有样式）                    | `--ff-warning`   |
| 7. 常规子任务/评论/截止日                | 复用 `v0.2.0` 原生 `ListChecks` / `MessageSquare` / `今天` | `--ff-ink-muted` |

- **真人员工随时插手**：点击卡片右下角头像弹出原 `ff-card-avatar-menu`，可直接点 **`我来接手`**（立即夺回认领权、释放 Agent 租约并将该单转为真人负责）或改派给其他真人/Agent。

#### V5. 抽屉首屏置顶「交付反馈单（Delivery Receipt）」与 10 秒复核操作台（`ContextInspector`）

当打开 `任务详情抽屉` 时，按任务当前态决定首屏置顶模块（优先级高于基础属性表单，实现 10 秒闭环）：

1. **当任务处于 `待复核（submitted_review）` 或已有交付单时**：首屏置顶 **`DeliveryReceiptCard`**
   - **完成摘要**：Agent 或真人员工提交的 2~4 句变更要点（支持 Markdown 列表简要渲染）。
   - **产物锚点条（Mono 字体）**：分支名、短 Commit SHA（`76426ba`）、PR/预览链接（可点击外跳）、改动文件统计（`+142 / -38 · 4 files`）。
   - **质检门禁徽章行**：确定性验证结论（`[Check] 门禁全绿 · 42 passed` 或 `[X] 门禁失败`）+ 独立 Reviewer 结论（`Reviewer: 通过` + 1 句核心评语）。
   - **10 秒复核决策区**（仅 `待复核` 态显示）：
     - 主 CTA：**`[✓ 验收通过]`**（一键移入 `已完成`，记录 `approved` 审计事件并触发下游 DAG 解锁）。
     - 次 CTA：**`[↩ 打回修改]`**（点击展开 1 个输入框填写打回理由 + 1 个复选框 **`[✓] 沉淀为该项目长期规范`**，回车提交即刻打回 `待领取` 并唤醒 Agent）。
   - **真人员工提交交付入口**：若当前任务由真人员工负责且在 `处理中`，首屏提供折叠态 **`[提交交付单并送审]`** 轻量入口，让真人与 Agent 遵循同一套高质量交付反馈规范。
2. **当任务处于 `待拍板（needs_decision / circuit_broken）` 时**：首屏置顶 **`DecisionPromptCard`**
   - 展示 Agent 的阻塞提问（含 2~3 个可选建议选项芯片，若 Agent 提供了 `options`）或 3 轮熔断失败摘要。
   - 人类可点选建议选项或输入一句话拍板回复，点击 **`[确认拍板并恢复派单]`**（若为熔断单，同时重置自动重试计数或提供 **`[转由我人工接手]`** 按钮）。

#### V6. 底部不可篡改「流转审计时间线（Audit Timeline）」

在 `ContextInspector` 最底部（`团队简评` 下方、可折叠默认展开最近 5 条）展示精简只读的流转时间线：

- 每行 1 句人类可读事件 + 相对/精确时间（Mono 字体）：
  - `14:02 · 林致远 创建并投入待领取`
  - `14:03 · 前端Agent 认领任务（自动）`
  - `14:11 · 前端Agent 提交交付（门禁全绿 · commit a3f91b2）`
  - `14:13 · 林致远 打回第 1 轮（规范已沉淀）`
  - `14:21 · 前端Agent 提交第 2 轮交付（门禁全绿 · commit 9c8e110）`
  - `14:22 · 林致远 验收通过`
- 审计记录为 append-only，前端不提供编辑或删除按钮。

#### V7. UI 严禁露出的技术噪音黑名单（Hard Anti-Bloat Guardrails）

以下内部运行态数据**严禁**出现在看板、卡片、顶栏、Dock 或默认展开的抽屉中：

| 严禁露出的技术噪音                                        | 为什么禁止                                          | 正确归宿                                                                                     |
| :-------------------------------------------------------- | :-------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| 心跳帧 / 心跳时间戳 / 租约剩余秒数倒计时                  | 引发无意义的视觉焦虑与重绘抖动                      | 后台租约表内部维护；前端仅在卡片显示粗粒度分钟数 `8m`                                        |
| 游标序列号 / Cursor Hash / ETag / Outbox 队列明细         | 属于协议层内部状态，人类无需理解                    | HTTP 响应头与 SQLite `fastflow_meta`                                                         |
| Agent 原始 stdout / stderr 长日志 / 工具调用流            | 把轻工作台变成臃肿终端大屏                          | 留在外部执行器日志文件或 CI/PR 链接，交付单仅保留 `artifactUrl` 外链                         |
| Token 消耗计数器 / USD 成本折线图 / 模型温度滑块          | FastFlow 是任务与决策台，不是 LLM Billing Dashboard | 归属外部编排器（Orca / Claude Code）自身统计                                                 |
| 乐观锁 `version` 编号 / CAS 冲突重试堆栈 / PID / 进程状态 | 工程实现细节                                        | 仅记入本地调试日志，绝不进人类审计时间线                                                     |
| 几十个自动调度开关（轮询频率、重试退避公式、心跳间隔）    | 增加人类配置负担                                    | 由后端内置合理默认值（10s / 20m / 3 轮），仅保留项目级 `并发数` 与 `放行策略` 2 个核心决策项 |

---

### 2.3 【不可见内部自动机制层 · Invisible Internal Mechanics】9 大机制详解

#### 机制 1：0-Token 增量游标轮询与变更唤醒（Cursor Poll）

- **核心目标**：让外部哨兵以极低开销（单次 SQL 查询 `<2ms`，**0 LLM Token**）实时感知工作区变化，仅在真正需要干活时才拉起大模型 Agent。
- **单调游标设计**：
  - 桌面端 SQLite 与云端 PostgreSQL 均维护严格单调递增的整型事件序号 `seq`（SQLite `INTEGER PRIMARY KEY AUTOINCREMENT` 于 `fastflow_task_events`；PostgreSQL `BIGSERIAL` 于 `task_audit_events`）。
  - 外部哨兵调用 `GET /agent/v1/poll?since_seq=<N>&project_id=<optional>`。
- **5 类精准唤醒事件**（仅当 `seq > since_seq` 且存在满足可领条件的任务时返回非空 `wakeups[]`，否则返回 `200 { nextSeq, wakeups: [] }`）：
  1. `task_claimable`：新任务进入 `待领取 (week)` 且允许该 Agent 认领、前置无阻塞。
  2. `changes_requested`：人类在 `待复核` 打回修改，原承接 Agent（或同专长 Agent）被立即唤醒带着打回批注增量返工。
  3. `decision_answered`：人类在 `[待拍板]` 回复了歧义提问或解除熔断恢复派单，唤醒 Agent 续做。
  4. `dependency_unblocked`：上游任务验收完成，导致本阻塞任务的所有前置依赖均已完成，自动进入可领集合。
  5. `lease_expired`：上一个 Agent 的租约超时被 Reaper 回收，任务重新变为可领取状态。
- **惰性触发清理**：每次 `GET /agent/v1/poll` 的前 0.5ms 顺带执行一次轻量 `reapExpiredLeases(now)`，保证即使桌面休眠刚唤醒，也能瞬间发现并回收僵尸单。

#### 机制 2：原子 CAS 认领锁（Atomic Claim & Optimistic Version Check）

- **核心目标**：彻底杜绝两个巡检 Agent 同一毫秒抢到同一张单，或「真人员工点“我来接手” + Agent 调 `claim`」发生竞态覆盖。
- **单事务原子校验（SQLite `BEGIN IMMEDIATE` / PostgreSQL 行级锁 `FOR UPDATE`）**：
  1. 读取目标 `task`（含当前 `version`、`column`、`executionState`、`agentClaimable`、`projectId`、`blockedByIds`、`assigneeId`）以及当前活跃租约 `fastflow_task_leases`。
  2. 若请求传入 `expectedVersion` 且 `task.version !== expectedVersion` → 返回 `409 VERSION_CONFLICT`。
  3. 若任务已存在未过期租约且 `holderId !== agentId` → 返回 `409 ALREADY_CLAIMED`（附当前持有者摘要）。
  4. 若 `task.executionState === "circuit_broken"` 或 `!task.agentClaimable` → 返回 `423 CIRCUIT_BROKEN`。
  5. 若存在未完成的 `blockedByIds` → 返回 `409 DEPENDENCY_BLOCKED`。
  6. 校验项目并发阀（机制 4）与项目分单策略（`dispatchPolicy === "human_only"` 则拒绝 `403 DISPATCH_POLICY_DENIED`；`specific_agent` 则校验 `assigneeId === agentId`）。
  7. 全部通过：在同一事务内更新 `task`（`column = "doing"`, `executionState = "in_progress"`, `assigneeId = agentId`, `version = version + 1`），`UPSERT fastflow_task_leases`（`expires_at = now + 20m`），写入 `fastflow_task_events (event_type = 'claimed')`，并入队 `fastflow_outbox`。

#### 机制 3：租约 TTL + 心跳续期 + 僵尸单自动回收（Lease & Heartbeat Reaper）

- **默认租约**：每次 `claim` 授予 `TTL = 1200s`（20 分钟），支持请求参数微调范围 `[300s, 3600s]`。
- **心跳续期**：执行期 Agent/外部编排器每 `120s ~ 300s` 调一次 `POST /agent/v1/tasks/:id/heartbeat`（附 `leaseToken` 与可选阶段短语），服务端原子校验 `leaseToken` 匹配后将 `expires_at` 顺延 `now + ttlSeconds`；**心跳不写入审计时间线、不递增 `task.version`、不触发 Outbox 同步**（彻底零噪音）。
- **双通道 Reaper（定时 + 惰性）**：
  - 后台每 `60s` 扫描一次 `expires_at <= now` 的活跃租约；同时 `poll` 与 `claim` 入口惰性调用同一幂等函数。
  - 回收动作（单事务）：删除过期租约记录 → 将任务 `column` 回退为 `"week"`（待领取）、`executionState` 置为 `"queued"`、`version += 1` → 写入 `fastflow_task_events (event_type = 'lease_expired')` → 入队 `fastflow_outbox` → 推送桌面 UI 热刷新。
  - 若同一任务连续发生租约超时（计入 `autoRetryCount`），触及 3 次同样触发机制 6 熔断器，防止恶意/坏死任务无限消耗算力。

#### 机制 4：同仓库并发写码限流阀（Per-Project Concurrency Gate）

- **核心目标**：从源头消灭多 Agent 同改一个仓库导致的 Git Merge Conflict 地狱。
- **算法逻辑**：
  - 在 `ProjectDevProfile` 中定义 `maxConcurrency`（默认 `1`，允许人类配置 `1..4`）。
  - 在 `poll` 过滤候选单与 `claim` 事务锁内部，原子统计：
    ```sql
    SELECT COUNT(*) FROM fastflow_task_leases
    WHERE project_id = ? AND expires_at > ? AND state = 'active'
    ```
  - 仅统计 **Agent 持有活跃租约的写码单**（不阻塞人类手动拖动普通非研发任务）。
  - 若 `activeCount >= project.devProfile.maxConcurrency`：
    - `poll` 响应自动将该项目的待领取任务标记为 `throttled: true` 或暂不放入 `wakeups`（避免哨兵白唤醒）；
    - 若 Agent 直接强行调 `claim`，直接返回 `429 PROJECT_CONCURRENCY_LIMIT`（附 `retryAfterSeconds: 30`）。
  - 当该项目的某张任务调用 `deliver`、`ask`、`release` 或被人类验收/接手时，活跃租约立即释放，并发槽毫秒级归还，下一次 10s 巡检自动拉起下一张任务。

#### 机制 5：前置依赖 DAG 自动解锁（Dependency Auto-Unlock）

- **复用现有资产**：直接复用 `packages/domain/src/task-orchestration.ts` 已验证的 `wouldCreateDependencyCycle()`（防环）与 `getDependentTasks()`（直接下游查找）。
- **自动解锁闭环**：
  - 当任意任务 `T_up` 进入 `已完成`（无论是人类点 `[验收通过]`、看板拖拽到 `done`、还是低风险门禁自动归档），后台事务自动查找所有 `blockedByIds` 包含 `T_up.id` 的未完成下游任务 `T_down`。
  - 对每个 `T_down`，检查其所有 `blockedByIds` 是否均已 `completed === true`。
  - 若已全部完成且 `T_down.column === "week"`（或处于 `blocked` 态），在同一事务中更新 `T_down.executionState = "queued"` 并写入一条 `dependency_unblocked` 事件（自增 `seq`），从而在下一次 10s 巡检时零延迟唤醒 Agent 接力下一环！

#### 机制 6：死循环与烧钱熔断器（`maxAutoRetries = 3` Circuit Breaker）

- **核心目标**：防止 Agent 陷入“改了测不过 → 再次改坏 → 烧干 Token”的无底洞。
- **计数口径**：任务实体维护 `autoRetryCount`（初始 `0`）与 `maxAutoRetries`（默认 `3`）。以下 3 类事件均使 `autoRetryCount += 1`：
  1. 人类点击 `[打回修改]`；
  2. Agent 提交的 `deliver` 门禁证据 `gatePassed === false` 且被后端退回修复；
  3. Agent 租约超时被 Reaper 回收（`lease_expired`）。
- **熔断触发**：
  - 一旦 `autoRetryCount >= maxAutoRetries`（默认 `3`），后台在同事务中强制执行：
    - `task.agentClaimable = false`
    - `task.executionState = "circuit_broken"`
    - 释放当前租约，写入 `circuit_broken` 审计事件
    - 推高看板左上角 `[待拍板 N]` 计数与 Dock 看板角标
  - 此后任何 Agent 对该任务的 `poll` / `claim` 均返回忽略或 `423 CIRCUIT_BROKEN`。
  - **解除方式**：仅人类可在抽屉「拍板卡」中显式点击 **`[补充指引并重置计数重新放行]`**（`autoRetryCount` 归零、`agentClaimable = true`、`executionState = "queued"`）或 **`[转由我人工接手]`**。

#### 机制 7：门禁证据校验与风险分级路由（Gate Provenance & Risk Routing）

- **核心目标**：绝不轻信 Agent 一句“我改好了”，交付必须携带可验证的结构化确定性证据。
- **交付单强校验（`POST /agent/v1/tasks/:id/deliver`）**：
  - 必填字段：`summary`（变更摘要）、`branch`、`commitSha`（匹配 7~40 位十六进制）、`checks[]`（至少 1 条确定性命令执行记录，含 `command`、`exitCode`、`durationMs`、`passedCount`/`failedCount`）。
  - 若项目配置了 `verifyCommand` 而 `checks` 中未覆盖该命令或任意必选检查 `exitCode !== 0`：
    - 若 Agent 标记为“自测未通过但请求人工介入” → 进入 `needs_decision`；
    - 否则返回 `422 GATE_EVIDENCE_INVALID` 拒绝进入 `待复核`（防止半成品污染人类复核区）。
- **风险分级自动路由**：
  - 任务具备 `riskLevel: "low" | "medium" | "high"`（默认 `"medium"`；支持按修改路径/高危模式自动升格，详见第 7.3 节）。
  - 路由规则：
    - **高/中风险（默认）**：`gatePassed === true` → 释放租约 → 移入 `review（待复核）`、`executionState = "submitted_review"` → 等待人类 10 秒复核。
    - **低风险 + 项目显式开启 `riskAutoApprovePolicy = "auto_low_risk"` + `gatePassed === true` + 独立 Reviewer 结论为 `"approved"`**：后台自动流转至 `done（已完成）`、`completed = true`、`executionState = "approved"`，记录 `auto_approved` 审计事件并触发机制 5（DAG 解锁）。

#### 机制 8：打回批注规范沉淀队列（Rule Writeback Buffer）

- **核心目标**：让团队的每一次 Code Review 教训自动复利，避免 Agent 反复踩同一个坑。
- **双通道生效闭环**：
  1. 人类在抽屉点击 `[打回修改]` 时，勾选 **`[✓] 沉淀为该项目长期规范`**（默认不勾选，避免随手一句话污染规范库）。
  2. 后台将打回批注封装为一条 `ProjectRule`（`id`, `projectId`, `content`, `sourceTaskId`, `createdBy`, `status: "pending_writeback" | "synced_to_repo"`, `createdAt`）写入 `fastflow_project_rules` 并随 Outbox 同步。
  3. **立即生效（实时注入）**：此后任何 Agent 调用 `GET /agent/v1/tasks/:id/context` 或 `claim` 领取该项目任务时，响应体中自动附带 `projectRules[]` 列表，外置编排器将其直接拼入 Agent System/Task Prompt。
  4. **仓库落盘（写回 `AGENTS.md`）**：外部哨兵或 Agent 可执行 `fastflow-agent rules sync --project <id> --file AGENTS.md`，将 `pending_writeback` 规则以幂等标记区块（`<!-- FASTFLOW_RULES_START --> ... <!-- FASTFLOW_RULES_END -->`）追加/更新至目标仓库 `AGENTS.md`，完成后回调 `POST /agent/v1/projects/:id/rules/ack` 将状态标为 `synced_to_repo`。

#### 机制 9：双模同构数据总线（Local Loopback ↔ SQLite WAL ↔ Tauri Event ↔ Outbox ↔ PostgreSQL）

- **核心目标**：解决单机极速协同与小团队多端同步并存的难题——本地 Agent 写完盘，桌面看板毫秒级跳变，同时不丢云同步！
- **数据流链路**：
  1. **桌面单机/联网模式**：本机 Agent 调 `http://127.0.0.1:<port>/agent/v1/*` → Tauri Rust 本地 HTTP 服务使用独立 WAL 连接执行原子事务：
     - 写入 `fastflow_entities`（更新 `task` JSON 与 `version`）
     - 写入 `fastflow_task_leases` / `fastflow_task_events`
     - 若当前已登录云同步（`fastflow_meta` 中存在 `auth-session-v1`），**同事务追加 `fastflow_outbox` 记录**（`entityType: "task"`, `operation: "upsert"`）
  2. **毫秒级 UI 热刷新**：Rust 事务提交后立刻调用：
     - `app.emit_to("main", "fastflow://agent-workspace-updated", { taskId, eventType, seq, requiresSync: true })`
     - 更新 `ShellState.pending_review_count` / `pending_decision_count` 并 `broadcast_state(&app)` 刷新 Dock 看板角标。
     - `apps/web/src/app.tsx` 监听到事件后执行静默增量刷新（保留当前输入框草稿与抽屉状态），若 `requiresSync && session` 则防抖 `1500ms` 自动触发一次 `syncWorkspace()`，将 Agent 写入的 Outbox 推送到 `server/api` PostgreSQL，其他真人员工设备即可实时拉取！
  3. **纯云端/异地 Agent 模式**：部署在远程服务器或另一台开发机的 Agent 直接将 `FASTFLOW_ENDPOINT` 指向团队 `server/api` 的 `/agent/v1/*`，服务端执行完全同构的 PostgreSQL 事务并写入 `sync_changes`，所有桌面与 Web 端通过现有 `/sync/pull` 自动拉取合并。

---

## 3. 状态机与端到端无人化流转时序

### 3.1 `TaskColumn` × `TaskExecutionState` 兼容映射矩阵

为了**100% 兼容 `v0.2.0` 的 `TasksView`（今天/本周/收件箱/全部）、`KanbanView`（平铺/按成员/本周 7 天）和已有历史数据**，不修改现有 `TaskColumn` 联合类型（`"backlog" | "week" | "doing" | "review" | "done" | null`），而是新增正交的 `executionState?: TaskExecutionState` 字段：

| 人类看板列 (`column`) | `completed` | `executionState`       | 业务含义                                | 是否在 `poll` 可领池                                      | 人类 UI 表现                                |
| :-------------------- | :---------- | :--------------------- | :-------------------------------------- | :-------------------------------------------------------- | :------------------------------------------ |
| `backlog` / `null`    | `false`     | `idle`（缺省）         | 需求池/收件箱草稿，尚未投入执行         | **否**                                                    | `[需求池 N]` 托盘 / 待办收件箱              |
| `week`                | `false`     | `queued` / `undefined` | 已投入 `待领取`（无阻塞）               | **是**（若非 `human_only` 且 `agentClaimable !== false`） | `待领取` 列                                 |
| `week`                | `false`     | `blocked`              | 有未完成前置依赖 `blockedByIds`         | **否**（等机制 5 解锁）                                   | `待领取` 列 + 锁链阻塞标记                  |
| `week`                | `false`     | `changes_requested`    | 人类打回待返工                          | **是**（优先路由原 Agent）                                | `待领取` 列 + `打回第N轮` 标记              |
| `doing`               | `false`     | `in_progress`          | 真人或 Agent 正在执行（Agent 持有租约） | **否**                                                    | `处理中` 列 + `Agent · 8m`                  |
| `week` / `doing`      | `false`     | `needs_decision`       | Agent 遇到需求歧义主动挂起反问          | **否**（等人类拍板）                                      | 保持原列 + 左上角 `[待拍板 N]` 高亮         |
| `week`                | `false`     | `circuit_broken`       | 连续 3 轮失败/打回/超时，强制熔断       | **否**（`agentClaimable=false`）                          | `待领取` 列 + `[待拍板 N]` + 红标 `3轮失败` |
| `review`              | `false`     | `submitted_review`     | 已交结构化交付单与门禁证据，待人类验收  | **否**                                                    | `待复核` 列 + 抽屉首屏「交付反馈单」        |
| `done`                | `true`      | `approved`             | 人类验收通过或低风险自动放行归档        | **否**                                                    | `已完成` 列（并触发下游 DAG 解锁）          |

> **向后兼容规则**：`v0.2.0` 旧任务没有 `executionState` 字段时，读取层通过纯函数 `resolveTaskExecutionState(task, allTasks)` 无缝推导：`completed || column === "done"` → `"approved"`；`column === "review"` → `"submitted_review"`；`column === "doing"` → `"in_progress"`；`column === "week"` 且存在未完成 `blockedByIds` → `"blocked"`，否则 `"queued"`；其余 → `"idle"`。

### 3.2 核心状态机流转图

```mermaid
stateDiagram-v2
  [*] --> idle: 建单入需求池 (backlog)
  idle --> queued: 投入待领取 (week)
  idle --> blocked: 投入待领取但有未完成前置

  blocked --> queued: 上游完成 · 机制5自动解锁

  queued --> in_progress: 机制2原子CAS认领 (claim) / 真人接手
  in_progress --> in_progress: 机制3心跳续期 (heartbeat)

  in_progress --> submitted_review: 交付且门禁校验通过 (deliver)
  in_progress --> approved: 低风险+自动放行+门禁与Reviewer全绿 (机制7)

  in_progress --> needs_decision: Agent 遇歧义提问 (ask, 释放并发槽)
  needs_decision --> queued: 人类拍板回复 (answer, 唤醒续做)

  in_progress --> queued: 租约20m超时 · 机制3自动回收 (autoRetryCount+1)
  in_progress --> circuit_broken: 超时且 autoRetryCount >= 3 (机制6)

  submitted_review --> approved: 人类10秒点[验收通过] (→ done)
  submitted_review --> changes_requested: 人类点[打回修改] (autoRetryCount+1, 可选沉淀规范)
  submitted_review --> circuit_broken: 打回后 autoRetryCount >= 3 (机制6)

  changes_requested --> in_progress: 游标唤醒 Agent 重新认领返工
  circuit_broken --> queued: 人类补充指引并重置计数放行
  circuit_broken --> in_progress: 人类点击[我来接手]转为真人执行

  approved --> [*]
```

### 3.3 五大端到端流转时序

#### 流程 A：正常无人化流（含 0-Token 巡检与独立质检）

```mermaid
sequenceDiagram
  autonumber
  actor H as 人类（桌面/Web）
  participant FF as FastFlow 控制面（SQLite/PG）
  participant S as 外部 0-Token 哨兵
  participant W as Agent 执行器（Git Worktree）
  participant G as 确定性门禁 + 独立 Reviewer

  H->>FF: 提需求并放入「待领取」(week)
  FF->>FF: 写 task + audit_event(seq=101)
  loop 每 10s 零成本轮询
    S->>FF: GET /agent/v1/poll?since_seq=100
    FF-->>S: { nextSeq: 101, wakeups: [task-42] }（<2ms, 0 Token）
  end
  S->>W: 仅在有 wakeup 时拉起 Worker + 创建独立 worktree
  W->>FF: POST /agent/v1/tasks/task-42/claim（原子 CAS + 并发阀检查）
  FF-->>W: 200 { leaseToken, expiresAt, taskContext, projectRules[] }
  FF-->>H: Tauri Event 热刷新：卡片自动滑入「处理中」
  W->>W: 结合 projectRules 编码实现
  W->>FF: POST /agent/v1/tasks/task-42/heartbeat（每 3m 静默续期）
  W->>G: 执行 verifyCommand + 独立 Reviewer 审 Diff
  G-->>W: Exit 0, 42 tests passed, Reviewer=approved
  W->>FF: POST /agent/v1/tasks/task-42/deliver（提交 DeliveryReceipt）
  FF->>FF: 校验门禁证据 + 释放租约 + 移入「待复核」+ 写 Outbox
  FF-->>H: 卡片滑入「待复核」，Dock 看板角标轻提示
  H->>FF: 打开抽屉 10 秒看完交付单，点 [验收通过]
  FF->>FF: 移入「已完成」+ 机制5扫描解锁下游 DAG 任务
```

#### 流程 B：人类打回修改 + 规范沉淀流

1. 人类在抽屉交付单点 `[打回修改]`，填写理由（如“不要用原生 `<select>`，改用项目统一芯片选择器”），并勾选 `[✓] 沉淀为该项目长期规范`。
2. FastFlow 同事务执行：
   - `task.column = "week"`, `task.executionState = "changes_requested"`, `task.autoRetryCount += 1`, `task.lastFeedback = { reason, round, by, at }`, `task.version += 1`；
   - 若勾选沉淀：写入 `fastflow_project_rules`（`status = "pending_writeback"`）；
   - 若 `autoRetryCount < 3`：写入 `changes_requested` 事件（自增 `seq`）并入队 Outbox；若已达 3 则直接进入流程 E（熔断）。
3. 外部哨兵在 10s 内通过 `poll` 收到 `changes_requested` 增量，携带**上轮分支名 + 人类打回批注 + 最新 `projectRules[]`** 唤醒 Agent 在原 Worktree 增量修正并再次提交交付。

#### 流程 C：歧义反问流（释放并发槽，不空耗算力）

1. Agent 领单阅读代码后发现需求存在业务二义性（如“导出 CSV 是按 UTC 还是东八区？”），调用 `POST /agent/v1/tasks/:id/ask`，提交 `question` 与可选 `options: ["东八区 UTC+8（推荐）", "UTC"]`。
2. FastFlow 同事务执行：**立即释放该任务活跃租约**（归还项目并发槽，允许该项目其他任务推进）、置 `task.executionState = "needs_decision"`、`task.pendingDecision = { id, question, options, askedBy, askedAt }`、写入 `decision_requested` 审计事件，桌面左上角 `[待拍板 N]` 实时 +1。
3. 人类点击 `[待拍板]` → 选定选项或键入一句回复 → 点 `[确认拍板并恢复派单]` → 写入 `decision_answered` 事件，任务回到 `queued` → 哨兵 10s 内唤醒 Agent 带着明确拍板继续完成。

#### 流程 D：超时回收流（防僵尸单）

1. Agent 进程意外 OOM/断网/宿主机重启，超过 `20m` 未发 `heartbeat`。
2. 下一次后台 60s Reaper 扫描（或任意哨兵调 `poll` 触发惰性 Reaper）发现 `expires_at <= now`：
   - 原子删除过期租约、任务回退 `column = "week"`, `executionState = "queued"`, `autoRetryCount += 1`；
   - 写入 `lease_expired` 审计事件（记录原持有者与过期时间）并热刷新桌面 UI；
   - 其他在线 Agent 在下一轮 `poll` 中无缝接盘，或在前端由真人员工一键接手。

#### 流程 E：3 轮熔断止损流

1. 任务累计达到 `autoRetryCount >= maxAutoRetries`（默认 `3`，无论是连续打回、门禁失败还是超时回收）。
2. 机制 6 强制将任务置为 `executionState = "circuit_broken"`、`agentClaimable = false`、`column = "week"`，释放所有租约并写入 `circuit_broken` 事件。
3. 任务自动进入 `[待拍板 N]`，卡片显示红标 `3轮失败待拍板`。任何外部 Agent 无法再认领（接口返回 `423 CIRCUIT_BROKEN`）。
4. 人类打开抽屉查看前 3 轮失败/打回摘要，选择：
   - **`[补充指引并重置计数重新放行]`**：附带新指令，`autoRetryCount = 0`, `agentClaimable = true`, `executionState = "queued"`；
   - **`[转由我人工接手]`**：`assigneeId = currentMember.id`, `column = "doing"`, `executionState = "in_progress"`；
   - 或直接删除/移回需求池。

---

## 4. 领域模型与存储层增量 Schema 设计

### 4.1 领域层 TypeScript 增量定义（`packages/domain`）

所有新增字段均严格采用**可选属性（optional）**或独立新类型，确保 `v0.2.0` 现有单测、seed 数据与 JSON 备份 100% 向前兼容。

#### 4.1.1 新建 `packages/domain/src/member.ts`（统一成员与 Agent 模型）

目前 `TeamMember` 仅定义在前端 `apps/web/src/types/workspace.ts`。`v0.3.0` 将其提升至 `@fastflow/domain`，并新增人机同构字段：

```ts
export type MemberId = string;
export type MemberKind = "human" | "agent";

export interface AgentCapabilities {
  skills: string[]; // 例如 ["frontend", "react", "e2e"]
  runtimeHint?: string; // 例如 "orca" | "claude-code" | "codex" | "custom"
  enabled: boolean; // 关闭后巡检接口停止向其派单
  defaultLeaseSeconds?: number; // 默认 1200 (20m)
  lastPollAt?: string | null; // 仅用于名册页轻状态提示（如“在线”），不进看板噪音
}

export interface WorkspaceMember {
  id: MemberId;
  name: string;
  short: string;
  role: string;
  dotColor: string;
  kind: MemberKind; // v0.2.0 缺失时默认归一化为 "human"
  agent?: AgentCapabilities | null;
  version?: number;
  updatedAt?: string;
}
```

#### 4.1.2 扩展 `packages/domain/src/project.ts`（项目研发上下文与长期规范）

保留现有 `Project` 字段，增量追加 `devProfile?: ProjectDevProfile` 与 `version?: number`：

```ts
export type ProjectDispatchPolicy = "human_or_agent" | "specific_agent" | "human_only";
export type RiskAutoApprovePolicy = "always_human_review" | "auto_low_risk";

export interface ProjectDevProfile {
  repoPath?: string | null; // 本地仓库根目录（桌面模式用，如 D:/code/todo-kanban）
  repoUrl?: string | null; // GitHub/Git URL（用于生成 Commit/PR 跳转链接）
  defaultBranch: string; // 默认 "main"
  verifyCommand?: string | null; // 确定性验收命令，如 "npm run typecheck && npm run test"
  dispatchPolicy: ProjectDispatchPolicy; // 默认 "human_or_agent"
  defaultAgentId?: string | null; // dispatchPolicy === "specific_agent" 时生效
  maxConcurrency: number; // 同仓并发写码上限，默认 1，范围 1..4
  riskAutoApprovePolicy: RiskAutoApprovePolicy; // 默认 "always_human_review"
}

export interface ProjectRule {
  id: string;
  projectId: ProjectId;
  content: string; // 规范条文（由人类打回时勾选沉淀或手动维护）
  sourceTaskId?: string | null;
  createdBy: string;
  status: "pending_writeback" | "synced_to_repo" | "archived";
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Project {
  id: ProjectId;
  name: string;
  color: string;
  isTeam: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  version?: number;
  devProfile?: ProjectDevProfile | null;
}
```

> **安全注意**：`WorkspaceProject.monthlyBudget` 属于财务配置，继续仅存于财务 `budgetConfig` / 前端视图，**绝不写入 `ProjectDevProfile`，亦绝不向 Agent API 暴露**。

#### 4.1.3 扩展 `packages/domain/src/task.ts`（状态机、交付反馈单、拍板卡与审计事件）

保留现有 `Task` 全部 22 个字段，增量追加以下研发协同字段：

```ts
export type TaskExecutionState =
  | "idle"
  | "queued"
  | "blocked"
  | "in_progress"
  | "submitted_review"
  | "changes_requested"
  | "needs_decision"
  | "circuit_broken"
  | "approved";

export type TaskRiskLevel = "low" | "medium" | "high";

export interface GateCheckResult {
  name: string; // 例如 "typecheck" / "unit-test" / "e2e"
  command: string;
  exitCode: number;
  durationMs: number;
  passedCount?: number;
  failedCount?: number;
  summary?: string; // 限 200 字，严禁塞入整段 stdout
}

export interface ReviewerVerdict {
  reviewerId: string; // 独立质检 Agent ID 或真人员工 ID
  reviewerName: string;
  verdict: "approved" | "changes_requested" | "skipped";
  summary: string; // 1~2 句核心审查结论
  reviewedAt: string;
}

export interface TaskDeliveryReceipt {
  id: string;
  round: number; // 第几轮交付（从 1 开始）
  submittedBy: MemberId;
  submittedByName: string;
  submittedAt: string;
  summary: string; // 人类可读变更摘要（2~4 句）
  branch?: string | null;
  commitSha?: string | null;
  prUrl?: string | null;
  artifactUrl?: string | null; // 外部完整日志/截图/构建报告链接
  diffStats?: { filesChanged: number; insertions: number; deletions: number } | null;
  checks: GateCheckResult[];
  gatePassed: boolean;
  reviewer?: ReviewerVerdict | null;
}

export interface TaskDecisionRequest {
  id: string;
  kind: "ambiguity" | "circuit_break" | "high_risk_approval";
  question: string;
  options?: string[];
  askedBy: MemberId;
  askedAt: string;
  answer?: string | null;
  answeredBy?: MemberId | null;
  answeredAt?: string | null;
}

export interface TaskReviewFeedback {
  round: number;
  reason: string;
  reviewerId: MemberId;
  reviewerName: string;
  promotedRuleId?: string | null;
  createdAt: string;
}

export type TaskAuditEventType =
  | "created"
  | "queued"
  | "claimed"
  | "released"
  | "lease_expired"
  | "decision_requested"
  | "decision_answered"
  | "delivered"
  | "approved"
  | "auto_approved"
  | "changes_requested"
  | "circuit_broken"
  | "circuit_reset"
  | "dependency_unblocked"
  | "human_takeover";

export interface TaskAuditEvent {
  seq?: number; // 后端分配的单调递增游标序号
  id: string;
  taskId: TaskId;
  projectId: ProjectId | null;
  eventType: TaskAuditEventType;
  actorId: MemberId;
  actorName: string;
  actorKind: "human" | "agent" | "system";
  summary: string; // 1 句人类可读事件摘要
  meta?: Record<string, unknown>; // 结构化扩展（如 commitSha, round, ruleId）
  occurredAt: string;
}

// 增量挂载到现有 Task 接口：
export interface Task {
  // ... 完整保留 v0.2.0 全部现有字段 ...
  executionState?: TaskExecutionState;
  riskLevel?: TaskRiskLevel; // 默认 "medium"
  requiredSkills?: string[]; // 可选：路由至对应专长 Agent
  agentClaimable?: boolean; // 默认 true；熔断或仅真人时为 false
  autoRetryCount?: number; // 默认 0
  maxAutoRetries?: number; // 默认 3
  activeLeaseHolderId?: MemberId | null; // 仅镜像当前持有者 ID（用于前端快速展示，权威锁在 leases 表）
  claimedAt?: string | null; // 用于前端展示 "8m" 粗粒度耗时
  latestDelivery?: TaskDeliveryReceipt | null;
  deliveryHistory?: TaskDeliveryReceipt[]; // 最多保留最近 5 轮交付快照
  pendingDecision?: TaskDecisionRequest | null;
  lastFeedback?: TaskReviewFeedback | null;
}
```

### 4.2 桌面端 SQLite 增量 Schema 与平滑迁移（`packages/storage/src/sqlite-repositories.ts` & `apps/desktop/src-tauri/src/main.rs`）

现有 `fastflow.sqlite3`（WAL 模式 + `foreign_keys = ON` + `busy_timeout = 5000`）已有 5 张表：`workspace_state`、`fastflow_entities`、`fastflow_outbox`、`fastflow_meta`、`fastflow_receipts`。

**`v0.3.0` 增量新增 4 张表（全部 `CREATE TABLE IF NOT EXISTS`，零破坏现有数据）**：

```sql
-- 1. 任务不可篡改审计流 & 0-Token 增量游标表（seq 即单调游标）
CREATE TABLE IF NOT EXISTS fastflow_task_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human', 'agent', 'system')),
  summary TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ff_task_events_task_seq
  ON fastflow_task_events (task_id, seq DESC);
CREATE INDEX IF NOT EXISTS idx_ff_task_events_project_seq
  ON fastflow_task_events (project_id, seq ASC);

-- 2. 任务原子认领租约表（支撑 CAS 互斥、心跳续期、超时回收与同仓并发计数）
CREATE TABLE IF NOT EXISTS fastflow_task_leases (
  task_id TEXT PRIMARY KEY,
  project_id TEXT,
  holder_id TEXT NOT NULL,
  holder_kind TEXT NOT NULL CHECK (holder_kind IN ('human', 'agent')),
  lease_token TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active')),
  claimed_at TEXT NOT NULL,
  last_heartbeat_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ff_task_leases_project_expires
  ON fastflow_task_leases (project_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_ff_task_leases_expires
  ON fastflow_task_leases (expires_at);

-- 3. Agent 最小权限凭证表（仅存 SHA-256 哈希，物理隔离账本权限）
CREATE TABLE IF NOT EXISTS fastflow_agent_tokens (
  id TEXT PRIMARY KEY,
  agent_member_id TEXT NOT NULL,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL, -- 固定仅允许 ["tasks:read","tasks:work","projects:dev_read","rules:read","rules:ack"]
  allowed_project_ids_json TEXT, -- NULL 表示工作区全部项目，或限定项目白名单
  revoked_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ff_agent_tokens_member
  ON fastflow_agent_tokens (agent_member_id);

-- 4. 项目规范沉淀队列（Rule Writeback Buffer）
CREATE TABLE IF NOT EXISTS fastflow_project_rules (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  content TEXT NOT NULL,
  source_task_id TEXT,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_writeback'
    CHECK (status IN ('pending_writeback', 'synced_to_repo', 'archived')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ff_project_rules_project_status
  ON fastflow_project_rules (project_id, status);
```

#### `v0.2.0` → `v0.3.0` 平滑迁移策略（零停机、幂等）

1. 启动时执行 `open_database`（Rust）与 `initializeSqliteStorage`（TS）的 `CREATE TABLE IF NOT EXISTS`，对已有 `fastflow_entities` / `fastflow_receipts` / `fastflow_outbox` / `fastflow_meta` **不做任何 `DROP` 或破坏性修改**。
2. 在 `fastflow_meta` 写入 `schema-migration-v0.3.0` 一次性幂等标记：
   - 扫描 `fastflow_entities WHERE entity_type = 'member'`，缺失 `kind` 的旧成员全部补齐 `kind: "human"`；
   - 扫描 `fastflow_entities WHERE entity_type = 'project'`，缺失 `devProfile` 的保持 `null`（不影响非研发项目）；
   - 历史 `fastflow_entities WHERE entity_type = 'task'` 原样保留，前端与 Rust 读取层按 `resolveTaskExecutionState` 动态兼容。
3. **关键收口**：改造 `apps/web/src/bridge/storage.ts` 与 `apps/web/src/app.tsx`，确保 `task` 的 `blockedByIds`、`summary`、`comments`、`subtasks` 以及全部 `v0.3.0` 字段每次修改时**同步写入 `fastflow_entities (entity_type='task')`**（而非仅存在 `workspace-meta-v1.taskExtras`），使 Rust 回环服务与 `server/api` 永远读到唯一真相源。

### 4.3 Web 端 IndexedDB 增量变更（`packages/storage/src/indexeddb-repositories.ts` & `browser-sync-state.ts`）

- 将 `DATABASE_VERSION` 从 `3` 升级至 `4`；
- 在 `onupgradeneeded` 中增量创建对象存储（保留现有 `tasks`, `notes`, `bills`, `outbox`, `meta`, `receipt_blobs`）：
  - `projects`（`keyPath: "id"`）
  - `members`（`keyPath: "id"`）
  - `task_events`（`keyPath: "id"`）
  - `project_rules`（`keyPath: "id"`）
- 在 `packages/sync/src/protocol.ts` 中扩展：
  ```ts
  export type SyncEntityType = "task" | "note" | "bill" | "project" | "member" | "task_event" | "project_rule";
  ```
- `SqliteRemoteChangeApplier` 与 `IndexedDbRemoteChangeApplier` 同步补齐对 `"member"`、`"task_event"`（按 `id` 幂等追加，忽略更新覆盖）、`"project_rule"` 的应用逻辑。

### 4.4 云端 PostgreSQL 迁移文件设计（`server/migrations/003_agent_dev_console.sql`）

现有 `server/migrations/001_initial.sql` 与 `002_auth_sessions.sql` 保持原样，新增 `003_agent_dev_console.sql`：

```sql
-- 1. 扩展 sync_entity_type 枚举（向后兼容现有同步日志）
ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'member';
ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'task_event';
ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'project_rule';

-- 2. Agent 最小权限 Token 表（与人类 auth_sessions 物理隔离）
CREATE TABLE agent_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_member_id TEXT NOT NULL,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[
    'tasks:read', 'tasks:work', 'projects:dev_read', 'rules:read', 'rules:ack'
  ],
  allowed_project_ids TEXT[],
  created_by UUID NOT NULL REFERENCES users(id),
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX agent_tokens_workspace_active_idx
  ON agent_tokens (workspace_id, agent_member_id) WHERE revoked_at IS NULL;

-- 3. 服务端任务物化索引表（支撑多 Agent 跨机原子 CAS 认领与并发控制，无需全表扫 sync_changes）
CREATE TABLE task_current_state (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  assignee_id TEXT NOT NULL,
  column_name TEXT,
  execution_state TEXT NOT NULL DEFAULT 'idle',
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  agent_claimable BOOLEAN NOT NULL DEFAULT TRUE,
  auto_retry_count INT NOT NULL DEFAULT 0,
  max_auto_retries INT NOT NULL DEFAULT 3,
  version BIGINT NOT NULL,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, task_id)
);
CREATE INDEX task_current_state_claimable_idx
  ON task_current_state (workspace_id, project_id, column_name, execution_state)
  WHERE completed = FALSE AND agent_claimable = TRUE;

-- 4. 服务端项目研发配置投影表（绝不存财务预算字段）
CREATE TABLE project_dev_profiles (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  dev_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id)
);

-- 5. 服务端任务租约表
CREATE TABLE task_leases (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  holder_id TEXT NOT NULL,
  holder_kind TEXT NOT NULL CHECK (holder_kind IN ('human', 'agent')),
  lease_token TEXT NOT NULL UNIQUE,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, task_id)
);
CREATE INDEX task_leases_project_expires_idx
  ON task_leases (workspace_id, project_id, expires_at);

-- 6. 服务端审计事件 & 0-Token 单调游标表
CREATE TABLE task_audit_events (
  seq BIGSERIAL PRIMARY KEY,
  id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human', 'agent', 'system')),
  summary TEXT NOT NULL,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX task_audit_events_ws_seq_idx
  ON task_audit_events (workspace_id, seq ASC);
CREATE INDEX task_audit_events_task_idx
  ON task_audit_events (workspace_id, task_id, seq DESC);

-- 7. 服务端项目规范沉淀表
CREATE TABLE project_rules (
  id TEXT NOT NULL,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  content TEXT NOT NULL,
  source_task_id TEXT,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_writeback',
  version BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX project_rules_ws_proj_status_idx
  ON project_rules (workspace_id, project_id, status);
```

---

## 5. 双模同构 Agent 协议与 API / CLI 规范

### 5.1 双模同构架构：本地回环（Tauri Rust）与云端（Fastify）一套契约

无论小团队处于**「纯本机离线/单人多 Agent 模式」**还是**「多人多机云同步模式」**，外部巡检哨兵与 CLI 面对的 HTTP 协议 **100% 同构**，仅切换 `FASTFLOW_ENDPOINT`：

| 维度            | 桌面本地回环模式（`apps/desktop/src-tauri`）                                                                        | 云端协同模式（`server/api` Fastify）                                        |
| :-------------- | :------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------- |
| **监听地址**    | 仅绑定 `127.0.0.1:<port>`（默认尝试 `17420..17429`，绝不绑 `0.0.0.0`）                                              | 团队部署地址（如 `https://fastflow.team.local` 或 `http://127.0.0.1:8787`） |
| **端点发现**    | 启动时写入 `%APPDATA%/com.fastflow.desktop/agent-runtime.json`（含 `port`, `pid`, `startedAt`；**不写明文 Token**） | 环境变量 `FASTFLOW_ENDPOINT` 或 `~/.fastflow-agent.json`                    |
| **并发与锁**    | 独立 WAL 只读/写入连接 + `BEGIN IMMEDIATE` 事务（避免长事务卡住前端 Tauri `sqlite_query` IPC）                      | PostgreSQL 事务 + `SELECT ... FOR UPDATE` 行锁                              |
| **UI 实时刷新** | 写事务成功后 `app.emit_to("main", "fastflow://agent-workspace-updated", ...)` + `broadcast_state`                   | 同步写入 `sync_changes`，客户端下一次 `/sync/pull`（或前端轮询/WS）合并更新 |
| **联网桥接**    | 本地写盘同时写入 `fastflow_outbox`，前端收到事件后自动将变更同步至云端                                              | 服务端直接落库为云端权威状态                                                |

**Tauri Rust 模块拆分规划（`apps/desktop/src-tauri`）**：

- `Cargo.toml` 增量引入极轻量同步/异步 HTTP 依赖（推荐 `tiny_http = "0.12"` + `sha2 = "0.10"` + `hex = "0.4"`，零 Tokio 重依赖，二进制增量 `< 300KB`，编译快且跨平台稳定）。
- `src/agent_server.rs`：启动后台线程运行 `127.0.0.1` HTTP 服务 + 60s 租约 Reaper 定时器；严格校验 `Host`、`Origin`（拒绝浏览器跨域）、`Authorization: Bearer ff_ag_...`；路由分发至 `/agent/v1/*`。
- `src/agent_db.rs`：封装 9 大自动机制的 Rust 侧 SQLite 事务函数（`poll_changes`、`claim_task`、`heartbeat_lease`、`ask_decision`、`deliver_task`、`release_lease`、`reap_expired_leases`、`list_project_rules`、`ack_project_rules`），并在写操作后自动拼接 `fastflow_outbox` 记录与触发 Tauri 事件。
- `src/main.rs`：新增 Tauri IPC 命令供人类前端管理 Agent Token 与获取本地回环端口：
  - `agent_server_info() -> { port, running, bindAddr }`
  - `agent_token_create(agentMemberId, label, allowedProjectIds) -> { id, plaintextToken }`（仅返回一次明文）
  - `agent_token_list() -> AgentTokenSummary[]`
  - `agent_token_revoke(tokenId)`

### 5.2 REST 端点完整规范（`/agent/v1/*`）

所有请求均需携带：`Authorization: Bearer ff_ag_<token>` 及 `Content-Type: application/json`。

| 方法与路径                              | 用途                                     | 核心入参                                                                                                                                                                   | 核心出参（`200/201`）                                                                                                                                      |
| :-------------------------------------- | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /agent/v1/health`                  | 探活与身份核验                           | 无                                                                                                                                                                         | `{ ok: true, mode: "desktop"\|"server", agentId, agentName, enabled, serverTime }`                                                                         |
| `GET /agent/v1/poll`                    | **0-Token 增量巡检**（<2ms）             | `?since_seq=100&project_id=p-core&limit=20`                                                                                                                                | `{ nextSeq, serverTime, wakeups: [{ seq, reason, taskId, projectId, title, priority, executionState, round, requiredSkills }], throttledProjects: [...] }` |
| `GET /agent/v1/tasks/:id/context`       | 读取单任务完整上下文（领单前预览或续做） | 路径 `:id`                                                                                                                                                                 | `{ task, projectDevProfile, blockedBy: [{id,title,completed}], comments, lastFeedback, pendingDecision, projectRules: ProjectRule[] }`                     |
| `POST /agent/v1/tasks/:id/claim`        | **原子 CAS 认领锁**                      | `{ expectedVersion?, leaseSeconds?: 1200, workerMeta?: { host, worktree } }`                                                                                               | `{ leaseToken, expiresAt, task, projectDevProfile, projectRules[] }`                                                                                       |
| `POST /agent/v1/tasks/:id/heartbeat`    | **静默租约续期**（零噪音）               | `{ leaseToken, extendSeconds?: 1200, stage?: "coding"\|"testing"\|"reviewing" }`                                                                                           | `{ ok: true, expiresAt }`                                                                                                                                  |
| `POST /agent/v1/tasks/:id/ask`          | **歧义反问并释放并发槽**                 | `{ leaseToken, question, options?: string[] }`                                                                                                                             | `{ ok: true, executionState: "needs_decision", decisionId }`                                                                                               |
| `POST /agent/v1/tasks/:id/deliver`      | **提交结构化交付反馈单**                 | `{ leaseToken, summary, branch, commitSha, prUrl?, artifactUrl?, diffStats?, checks: GateCheckResult[], reviewer?: ReviewerVerdict, riskLevel?: "low"\|"medium"\|"high" }` | `{ ok: true, receiptId, nextColumn: "review"\|"done", executionState: "submitted_review"\|"approved", autoApproved: boolean }`                             |
| `POST /agent/v1/tasks/:id/release`      | 主动放弃认领（如本机缺少目标仓库）       | `{ leaseToken, reason }`                                                                                                                                                   | `{ ok: true, nextColumn: "week", executionState: "queued" }`                                                                                               |
| `GET /agent/v1/projects/:id/rules`      | 拉取项目长期规范                         | `?status=pending_writeback\|all`                                                                                                                                           | `{ projectId, rules: ProjectRule[] }`                                                                                                                      |
| `POST /agent/v1/projects/:id/rules/ack` | 确认规范已写回目标仓库 `AGENTS.md`       | `{ ruleIds: string[], targetFile: "AGENTS.md", commitSha? }`                                                                                                               | `{ ok: true, ackedCount }`                                                                                                                                 |

#### 标准化业务错误码契约

| HTTP 状态码 | `code`                          | 触发场景                                                                    | 外部哨兵/Agent 预期处理动作             |
| :---------- | :------------------------------ | :-------------------------------------------------------------------------- | :-------------------------------------- |
| `401`       | `INVALID_AGENT_TOKEN`           | Token 不存在、已吊销或格式非法                                              | 停止轮询并告警宿主机管理员更换 Token    |
| `403`       | `AGENT_DISABLED`                | 人类在名册中暂停了该 Agent                                                  | 进入低频待机（如 60s 探活），不报错刷屏 |
| `403`       | `SCOPE_DENIED_FINANCE_ISOLATED` | Agent Token 试图访问 `/sync/*`、`/bills/*`、`/ai/parse-ledger` 等非授权端点 | 立即拒绝并记录安全告警日志              |
| `403`       | `DISPATCH_POLICY_DENIED`        | 项目设为 `human_only` 或指定了其他 Agent                                    | 跳过该任务，不计重试                    |
| `409`       | `ALREADY_CLAIMED`               | 并发抢单失败，已被另一 Agent 或真人认领                                     | 静默放弃，继续处理 `wakeups` 中下一项   |
| `409`       | `VERSION_CONFLICT`              | 乐观锁 `expectedVersion` 过期（人类刚修改任务）                             | 重新拉取 `context` 后决定是否再认领     |
| `409`       | `DEPENDENCY_BLOCKED`            | 存在未完成前置任务 `blockedByIds`                                           | 跳过，等待 `dependency_unblocked` 事件  |
| `422`       | `GATE_EVIDENCE_INVALID`         | 交付单缺少必填 `commitSha` / `checks` 或必选门禁未通过                      | 留在本轮 worktree 修复后重新提交        |
| `423`       | `CIRCUIT_BROKEN`                | 已达 3 轮熔断上限或 `agentClaimable = false`                                | 停止尝试，等待人类在 `[待拍板]` 解锁    |
| `429`       | `PROJECT_CONCURRENCY_LIMIT`     | 该项目在制 Agent 数已达 `maxConcurrency`                                    | 退避 `retryAfterSeconds` 后下一轮再试   |

### 5.3 零依赖 CLI 工具规范（`fastflow-agent`）

新建轻量工作区包 `packages/agent-cli`（纯 Node.js 22+ ESM，**0 第三方运行时依赖**，直接用原生 `fetch`、`node:fs`、`node:child_process`），供所有 Agent 与 Shell 哨兵 1 行命令调用：

```bash
# 环境变量配置（或读取 ~/.fastflow-agent.json；若未指定 ENDPOINT 自动探测桌面端 agent-runtime.json）
export FASTFLOW_ENDPOINT="http://127.0.0.1:17420"
export FASTFLOW_AGENT_TOKEN="ff_ag_xxxxxxxx"

# 1. 0-Token 巡检（退出码 0 输出 JSON；无唤醒时快速返回）
fastflow-agent poll --since-seq 100 --json

# 2. 原子领单并输出完整上下文 + 项目规范
fastflow-agent claim <taskId> --lease 1200 --json

# 3. 后台保活心跳
fastflow-agent heartbeat <taskId> --lease-token <tok> --stage coding

# 4. 遇需求歧义反问并释放并发槽
fastflow-agent ask <taskId> --lease-token <tok> \
  --question "导出时间按东八区还是 UTC？" \
  --option "东八区 UTC+8（推荐）" --option "UTC"

# 5. 提交结构化交付单（自动从当前 git worktree 采集 branch / commitSha / diffStats）
fastflow-agent deliver <taskId> --lease-token <tok> \
  --summary "完成看板待拍板悬浮托盘与拍板回复接口" \
  --checks-file .fastflow/checks.json \
  --reviewer-verdict approved --reviewer-summary "Diff 干净，无越界改动"

# 6. 同步项目沉淀规范到目标仓库 AGENTS.md 并回执
fastflow-agent rules sync --project p-core --file AGENTS.md
```

### 5.4 外部「0-Token 巡检哨兵 + Worktree 隔离 + Gatekeeper 质检」参考编排

FastFlow 仓库 `docs/`（或后续 `scripts/agent-sentinel-example.mjs`）提供一份约 150 行的参考守护进程模板，展示外部执行面如何与 Orca / Claude Code / Codex 协同：

```text
[外部轻量守护进程 sentinel.mjs · 常驻内存 ~25MB · 0 Token]
  └─ 每 10 秒执行: GET /agent/v1/poll?since_seq=<cursor>
       ├─ wakeups 为空 → 仅更新 cursor，sleep 10s（零大模型调用！）
       └─ wakeups 非空 → 逐个任务：
            1. 调 fastflow-agent claim <taskId> 获取 leaseToken + repoPath + verifyCommand + projectRules
               (若返回 409/429/423，直接跳过)
            2. 在 repoPath 执行 git worktree add ../wt-<taskId> -b ff/<taskId> <defaultBranch>
            3. 启动子协程每 3 分钟调 fastflow-agent heartbeat
            4. 拼装标准 Prompt（任务标题/描述 + 打回批注 + 拍板答复 + projectRules），
               拉起用户配置的 VibeCoding 执行器（Claude Code / Codex / Orca Worker）在 wt-<taskId> 中工作
            5. 执行器结束后，哨兵自动在 wt-<taskId> 运行项目 verifyCommand 收集确定性 checks.json
            6. （可选）拉起独立只读 Gatekeeper Reviewer 审阅 git diff，输出 reviewer verdict
            7. 若门禁全绿 → 调 fastflow-agent deliver 提交交付反馈单
            8. 停止心跳子协程，按策略保留分支/清理 worktree，继续下一轮 10s 巡检
```

---

## 6. 前端（`apps/web`）组件级改造清单与极简视觉约束

### 6.1 严守 `DESIGN.md` 与 Unslop Craft 红线

本次前端改造必须 **100% 通过** `tests/e2e/web.spec.ts` 中已有的 `runUnslopAudit(page)` 以及桌面壳指标断言：

- **Dock 按钮数严格等于 `6`**（`buttonCount === 6`），不新增任何导航按钮；仅在 `Dock.tsx` 与 `DockWindow.tsx` 中将 `pendingBoardCount`（待复核 + 待拍板总数）映射为 `看板` 图标右上角的克制小圆点（复用 `.ff-dock-badge-dot` 样式）。
- **单行 `48px` 页头高度铁律**（`topbarHeight === 48`, `contentRatio >= 0.88`）：`[待拍板 N]` 仅在 `N > 0` 时出现，宽度紧凑（`~78px`），确保 `1180px` 看板宽度下页头零换行、零挤占捕捉框。
- **卡片高度预算**：`.ff-board-card.is-compact-2line` 维持 `~72–78px` 两行布局；每卡最多露出 1 枚状态信号胶囊，绝不渲染多行状态仪表盘。
- **零禁止样式**：严禁 `linear-gradient` / `radial-gradient` / `backdrop-filter` / `font-weight >= 700` / `< 12px` 直出文本（`<kbd>` 除外）/ 原生 `<select>` / `<input type="date">` / 装饰性 Emoji 或 `✦`。所有状态图标一律采用 `lucide-react`（`Bot`, `Zap`, `CheckCircle2`, `CornerUpLeft`, `AlertTriangle`, `HelpCircle`, `GitCommitHorizontal`, `Settings2`）。

### 6.2 组件级精确改造清单

| 文件路径                                              | 改造类型 | 具体改造内容                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :---------------------------------------------------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/types/workspace.ts`                     | 修改     | 1) 将 `BOARD_COLUMNS` 展示标签升级为 `待领取 / 处理中 / 待复核 / 已完成`（底层 `id` 保持 `week / doing / review / done` 不变）；2) `TeamMember` 复用 `@fastflow/domain` `WorkspaceMember`（补 `kind`, `agent`）；3) `WorkspaceProject` 补 `devProfile?: ProjectDevProfile \| null`；4) 新增 `pendingDecisionCount` 等派生视图类型                                                                                                                                                |
| `apps/web/src/bridge/tauri.ts`                        | 修改     | 1) `NativePanelState` 新增 `pendingBoardCount?: number`；2) 新增 `listenAgentWorkspaceUpdated` 监听 `fastflow://agent-workspace-updated`；3) 封装 `getAgentServerInfo`、`createAgentToken`、`listAgentTokens`、`revokeAgentToken` Tauri IPC                                                                                                                                                                                                                                      |
| `apps/web/src/bridge/storage.ts`                      | 修改     | 1) 新增 `taskEvents` 与 `projectRules` 仓储封装（SQLite / IndexedDB 双后端）；2) 修复任务写盘同步：确保 `Task` 核心对象与 `taskExtras` 始终同写，使 Rust 回环服务读到完整字段                                                                                                                                                                                                                                                                                                    |
| `apps/web/src/app.tsx`                                | 修改     | 1) 监听 `fastflow://agent-workspace-updated`，静默热刷新任务/事件列表并按需防抖触发 `syncWorkspace()`；2) 看板 `headerControls` 中将 `待排期` 标签更新为 `需求池`，在 `needsDecisionCount > 0` 时条件渲染 `[待拍板 N]` 芯片，在项目下拉菜单每项右侧增加 `Settings2` 按钮打开 `ProjectProfileModal`；3) 实现 `approveTaskDelivery`、`rejectTaskDelivery`（含沉淀规范）、`answerTaskDecision`、`resetCircuitBreaker`、`humanTakeoverTask` 五个核心动作（均写审计事件 + 进 Outbox） |
| `apps/web/src/components/Dock.tsx` & `DockWindow.tsx` | 微调     | 保持 6 钮不变；为 `board` 导航钮支持 `hasBoardDot`（当 `pendingBoardCount > 0` 时展示小圆点，hover `title` 提示 `看板（N 项待复核/待拍板）`）                                                                                                                                                                                                                                                                                                                                    |
| `apps/web/src/components/KanbanView.tsx`              | 修改     | 1) 卡片脚注按第 2.2.V4 优先级渲染至多 1 枚状态信号；2) Agent 头像渲染微缩 `Bot` 角标；3) 悬浮托盘支持 `[需求池]` 与新增 `[待拍板]` 互斥打开，不挤窄主列                                                                                                                                                                                                                                                                                                                          |
| `apps/web/src/components/ContextInspector.tsx`        | 修改     | 1) 任务抽屉首屏按状态条件置顶 `DeliveryReceiptCard`（交付反馈单 + 10 秒验收/打回台）或 `DecisionPromptCard`（拍板卡）；2) 真人处理中任务提供折叠态「提交交付单」表单；3) 底部新增只读「流转审计时间线（Audit Timeline）」                                                                                                                                                                                                                                                        |
| `apps/web/src/components/SyncPopover.tsx`             | 微调     | 新增 1 行克制入口 `成员与 Agent 名册 →`（以及本地回环状态徽标如 `本地接口 :17420`，不塞长表单）                                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/web/src/components/DeliveryReceiptCard.tsx`     | **新建** | 交付反馈单 + 10 秒复核操作台（摘要、Commit/Branch/PR、门禁与 Reviewer 结论、`[验收通过]` / `[打回修改]` + `[沉淀为项目规范]` 勾选）                                                                                                                                                                                                                                                                                                                                              |
| `apps/web/src/components/DecisionPromptCard.tsx`      | **新建** | 歧义反问快捷选项拍板卡 & 3 轮熔断恢复/人工接手操作台                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `apps/web/src/components/DecisionQueueTray.tsx`       | **新建** | `[待拍板 N]` 轻量悬浮托盘（复用 `ff-backlog-floating-tray` 视觉样式，零新样式套娃）                                                                                                                                                                                                                                                                                                                                                                                              |
| `apps/web/src/components/ProjectProfileModal.tsx`     | **新建** | 项目研发上下文配置模态框（仓库路径/URL、主分支、验收命令、分单策略、并发数、放行策略、规范管理）                                                                                                                                                                                                                                                                                                                                                                                 |
| `apps/web/src/components/AgentRosterModal.tsx`        | **新建** | 人机同构成员与 Agent 名册弹窗（增删/启用暂停、Token 生成与吊销、一键复制 10 行标准接入 Prompt / CLI 命令）                                                                                                                                                                                                                                                                                                                                                                       |

---

## 7. 安全性、权限边界与防翻车护栏

### 7.1 财务账本对 Agent Token 的物理级权限隔离（核心安全红线）

对现有 `v0.2.0` 代码的核查发现：当前 `server/api/src/app.ts` 的 `/sync/push` 与 `/sync/pull` 仅区分用户登录态，未对实体类型做凭证域隔离。若直接让 Agent 复用人类 Session Token，将导致 Agent 可以读取公司全部现金流、个人报销、发票原图与预算配置——**这是绝对不可接受的安全漏洞**。

`v0.3.0` 实施**四重物理隔离**：

1. **凭证前缀与存储表物理分离**：
   - 人类登录凭证继续存于 `auth_sessions`（云端）与 `fastflow_meta["auth-session-v1"]`（本地）。
   - Agent 凭证采用专属前缀 `ff_ag_`（32 字节 CSPRNG base64url），仅存 SHA-256 哈希于独立表 `agent_tokens` / `fastflow_agent_tokens`。
2. **路由级硬隔离（Deny-by-Default）**：
   - `server/api` 与桌面 Rust 回环服务的 `authenticateHuman` 显式拒绝 `ff_ag_` 前缀 Token；
   - Agent Token **仅能访问 `/agent/v1/*` 命名空间**，对 `/sync/*`、`/auth/*`、`/workspaces/*`、`/ai/parse-ledger` 一律返回 `403 SCOPE_DENIED_FINANCE_ISOLATED`。
3. **实体与字段级白名单过滤**：
   - `/agent/v1/*` 所有 SQL 查询**硬编码仅访问** `task`、`project`、`member`、`task_events`、`task_leases`、`project_rules`；代码中不引入、不查询 `bill`、`fastflow_receipts`、`finance-budgets-v1`。
   - 返回给 Agent 的 `ProjectDevProfile` 仅包含研发字段，强制剥离 `monthlyBudget`、`budgetConfig`。
   - 若任务 `sourceNoteId` 关联了一条闪念，仅在任务自身 `summary` 中传递必要需求说明，不向 Agent 开放全量 `notes` 库遍历接口。
4. **最小项目范围约束**：
   - 创建 Agent Token 时可选绑定 `allowedProjectIds`（如仅允许“前端Agent”访问 `p-brand` 仓库），跨项目读写直接 `403`。

### 7.2 本机回环服务防攻击保护（Desktop `127.0.0.1`）

桌面端暴露本地 HTTP 服务时，必须防范恶意网页通过浏览器发起 CSRF 或 DNS Rebinding 攻击：

- **严格绑定回环网卡**：仅监听 `127.0.0.1:<port>`，绝不监听 `0.0.0.0` 或局域网 IP。
- **`Host` 头白名单校验**：仅允许 `Host: 127.0.0.1:<port>` 或 `localhost:<port>`，其它 `Host` 立即返回 `403`（阻断 DNS Rebinding）。
- **拒绝浏览器跨域请求**：不返回宽泛 CORS `Access-Control-Allow-Origin: *`；任何携带非空 `Origin` 头的请求直接拒绝 `403`（CLI / 后台哨兵不发 `Origin` 头）。
- **强制 Bearer 鉴权 + 常量时间比较**：除 `GET /agent/v1/health` 的基础存活性外（或连 health 均需鉴权），所有端点强制 `Authorization: Bearer ff_ag_...`，服务端使用 `timingSafeEqual` / 常量时间比较 SHA-256 哈希。
- **防明文泄漏**：`agent-runtime.json` 仅存端口与 PID，**绝不落盘明文 Token**；Token 仅在人类点击 `[生成 Token]` 时一次性展示，之后仅支持吊销（`revoked_at`）或重新生成。

### 7.3 准无人化防翻车护栏

| 风险场景                      | 护栏机制                                                                                                                                                                                                                                                                                                                  |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **高危改动偷偷自动归档**      | 若交付单满足以下任一条件，服务端强制将 `riskLevel` 升格为 `"high"`，**覆盖项目自动放行策略，强制停在 `待复核`**：① `diffStats.filesChanged > 15` 或 `deletions > 300`；② 改动涉及数据库迁移（`migrations/`）、认证鉴权（`auth`）、财务账本（`bill`/`finance`/`ledger`）、CI/发布脚本；③ 独立 Reviewer 结论非 `"approved"` |
| **Agent 乱改主分支代码**      | 参考编排协议强制要求在独立 `git worktree` + 特性分支（`ff/<taskId>`）执行；`deliver` 校验 `branch !== project.devProfile.defaultBranch`（若直接提交到 `main`，默认降级拦截或要求显式配置允许）                                                                                                                            |
| **无限死循环烧 Token**        | 机制 6 硬上限 `maxAutoRetries = 3`；同时单任务每分钟 `claim` / `deliver` 频控（最多 6 次/分钟）防脚本 Bug 打爆本地 SQLite                                                                                                                                                                                                 |
| **真人员工与 Agent 抢单冲突** | 人类在 UI 点击 `[我来接手]` 或将卡片拖给自己时，享有**最高优先级**：后端立即强制吊销当前 Agent 的 `leaseToken` 并写入 `human_takeover` 审计事件；Agent 后续 `heartbeat` 或 `deliver` 会收到 `409 LEASE_PREEMPTED_BY_HUMAN` 并优雅中止                                                                                     |
| **离线单机编辑后联网冲突**    | 本地 Agent 修改全部递增 `task.version` 并写入 `fastflow_outbox`；联网同步遵循现有 `version + occurredAt` 冲突收敛，且服务端 `task_audit_events` 按 UUID 幂等去重                                                                                                                                                          |

---

## 8. 四大智能编排核心机制 & 全环节后台可编辑中台（Orchestration Studio）

> **老板拍板定稿要求**：拆单时用到的提示词以及全链路各个细节环节的提示词，都要允许后台可视化编辑；每个环节选用的模型、推理强度、失败升档目标与异构校验策略，也全部允许后台自由编辑并实时生效。

### 8.1 代码感知分级智能拆单（Code-Aware Tiered Decomposition）

1. **分级直通原则（不乱拆）**：
   - **S 级（单模块/单文件明确改动）**：直通建单，不强行切碎上下文；
   - **M / L 级（跨层、跨模块或含多子句需求）**：结合项目档案（`repoPath`、`verifyCommand`、`projectRules`、`promptAddendum`）与可编辑的 `triage_decompose` 提示词模板，按「契约/领域层先行 → 服务/接口实现 → 前端界面精修 → 测试验收」自动拆解为结构化 DAG 子卡。
2. **`writeScope` 重叠自动加串行锁（防合并冲突）**：
   - 每张子卡显式声明预计写入目录/文件范围 `writeScope: string[]`（如 `["packages/domain/", "packages/storage/"]`）；
   - 引擎自动执行 `enforceDisjointWriteScopeDependencies(subtasks)`：若任意两张并行子卡的 `writeScope` 存在目录前缀包含或文件交集，自动将后序任务加入 `blockedBy` 串行依赖链，确保并行 Agent 绝不踩同一份代码。
3. **自动区分真人与 Agent 执行（`targetActorType`）**：
   - 自动识别涉及硬件真机联调、申请第三方密钥/证书、商务确认、线下审批等步骤标记为 `targetActorType: "human"`，其余研发子卡匹配对应 `stageSlot`（`core_build` / `ui_craft` / `fast_sprint`）。
4. **双引擎兜底 + 拆单预览确认卡**：
   - 若后台为 `triage_decompose` 配置了可用模型 Key 或本地 Ollama 端点，自动按后台编辑后的系统提示词 + 所选模型生成结构化方案；
   - 未配 Key 或超时时无缝降级至 **0ms 本地智能规则拆单引擎**，开箱即用；
   - 所有拆单均先进入 **「智能拆单预览确认卡（`DecompositionPreviewModal`）」**，人类可直接在预览卡增删子卡、修改标题、切换每张卡的执行环节/模型或改为真人，确认后一次性落库并自动连好 `blockedBy` 依赖。

### 8.2 六大编排环节（五档模型槽位）全量后台可编辑中心（Orchestration Studio）

系统内置 6 个完整可编辑的编排环节 `OrchestrationStageConfig`，人类管理员（`owner / admin`）可在页头 **`[编排配置]`** 工作台自由修改每个环节的模型与提示词，落盘至本地 SQLite / IndexedDB 并同步团队：

| 序号 | `stageKey`            | 环节名称                | 默认模型档位与策略                                                                                                    | 核心用途                                                                           |
| :--- | :-------------------- | :---------------------- | :-------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| ①    | `triage_decompose`    | 需求分级与智能拆单      | L1 架构决策档（默认 `claude-opus-4-6` / `high`）                                                                      | 判别 S/M/L 复杂度、划定 `writeScope`、拆解无冲突 DAG 与人机分工                    |
| ②    | `preflight_handshake` | 派单简报与 30s 探路握手 | L4 轻量快速档（默认 `gemini-2.5-flash` / `low`）                                                                      | 拼装父需求 + 上游接力契约 + 项目规范，约束 Agent 动刀前 30s 回传拟改方案/改派/反问 |
| ③    | `core_build`          | 主力硬核工程编码        | L2 主力工程档（默认 `claude-sonnet-4-6` / `medium`，失败可升档至 `triage_decompose`）                                 | 后端协议、状态机、存储迁移、复杂业务逻辑编码                                       |
| ④    | `ui_craft`            | 前端与交互审美精修      | L3 视觉交互档（默认 `claude-sonnet-4-6` / `medium`，失败可升档至 `triage_decompose`）                                 | React/CSS 视觉精修、无障与 Unslop 视觉门禁、动效微调                               |
| ⑤    | `fast_sprint`         | 高速轻量冲刺与升档      | L4 轻量冲刺档（默认 `gemini-2.5-flash` / `low`，**首轮失败自动升档 `escalateToStage: "core_build"`**）                | 文案调整、小修小补、单测补齐、配置修改                                             |
| ⑥    | `cross_review`        | 异构交叉审查            | L5 异构审查档（默认 `gpt-5.4` / `high`，**开启 `enforceHeterogeneous: true` + `fallbackModelId: "gemini-2.5-pro"`**） | 独立审阅 Diff 与门禁结果，强制与写码模型不同源防自审盲区                           |

**每个环节的可编辑配置项**：

- **模型配置**：`provider`（`anthropic` / `openai` / `gemini` / `openai_compatible` / `ollama` / `cli_agent`）、`baseUrl`、`apiKey`（密码框掩码存储，**严禁在 `/agent/v1/*` 接口返回明文**）、`modelId`（自由输入 + 快捷预设芯片）、`reasoningEffort`（`low | medium | high`）、`temperature`、`maxAutoRetries`（默认 3）、`escalateToStage`（失败自动升档目标环节）、`enforceHeterogeneous` & `fallbackProvider` & `fallbackModelId`（异构交叉审查兜底）。
- **提示词配置**：`systemPromptTemplate`、`taskBriefTemplate`、支持可点击插入的变量标签（`{{project_name}}`、`{{repo_path}}`、`{{verify_command}}`、`{{parent_goal}}`、`{{task_title}}`、`{{acceptance_criteria}}`、`{{write_scope}}`、`{{upstream_handoffs}}`、`{{project_rules}}`、`{{project_prompt_addendum}}`、`{{available_agents}}`、`{{git_diff}}`）、实时 **[渲染预览]**、递增 `templateVersion` 版本号、一键 **[恢复出厂默认]**，并支持与项目级 `promptAddendum` 及 `stageModelOverrides` 实时叠加生效。

### 8.3 分配双向沟通握手协议（Bidirectional Dispatch & Preflight Handshake）

1. **下行自动打包 `dispatchBrief`（`POST /agent/v1/tasks/:id/claim` 响应体）**：
   - 自动汇总：父需求全景背景 `parentGoal`、**上游已完成前置任务的交付接力单 `upstreamHandoffs[]`**（Commit SHA / 改动文件 / 摘要）、本卡 `writeScope` 与 `acceptanceCriteria`、`verifyCommand`、项目历史打回沉淀规范 `projectRules[]`、项目额外提示词 `promptAddendum`；
   - 实时调用后台保存的环节模板渲染 `renderedSystemPrompt` 与 `renderedTaskBrief`；
   - 实时路由 `assignedModel`：若 `retryCount > 0` 按 `escalateToStage` 自动升档高阶模型并记入审计流；若 `cross_review` 开启异构校验，自动确保审查模型与编码模型异构。
2. **上行动刀前 30 秒探路预检（`POST /agent/v1/tasks/:id/preflight`）**：
   - `mode: "ack_plan"`：提交 ~50 字拟改方案与 `plannedFiles[]`，确认写范围无误，任务平滑推进至脉冲阶段 `1. 探路确认`；
   - `mode: "request_reassign"`：发现任务与自身专长/上下文不匹配时，无损释放租约并附建议目标槽位 `suggestedStageSlot` 供自动改派；
   - `mode: "ask_human"`：发现业务歧义时，提交 `question` + `options[]`（含推荐项），立即释放并发槽并将任务推入左上角 **`[待拍板 N]`** 等待人类 1 秒点选拍板。

### 8.4 五段式结构化进度微脉冲 + 真人中途叮嘱实时捎带

1. **五段式结构化进度脉冲（`progressPulse`）**：
   - `1. 探路确认` → `2. 编码实现` → `3. 门禁自测` → `4. 异构审查` → `5. 待复核`；
   - 看板 `处理中` 卡片脚注仅以 5 格极简微进度点 + 1 句阶段短语克制呈现，不输出长日志或毫秒级倒计时。
2. **真人中途叮嘱实时捎带（`pendingHumanSteer`）**：
   - 人类在抽屉看到任务正在执行（或查看 30s 探路摘要后想补一句要求），无需打断任务重来，直接在抽屉输入一句 **`[中途叮嘱]`** 回车落盘；
   - Agent 每次调用 `POST /agent/v1/tasks/:id/progress`（或 `/heartbeat`）续期并上报微脉冲时，服务端在响应体 `humanSteer` 字段毫秒级捎带该叮嘱指令并标记 `deliveredAt`，实现人机低摩擦异步纠偏。

---

## 9. `v0.3.0` 分步实施计划（5 个原子 Commit）与自动化验收矩阵

### 9.1 分步实施计划（5 个原子 Commit，严格按依赖序推进）

> 每个 Commit 均需保证 `npm run typecheck && npm run test`（涉及 Rust 时加 `npm run check:desktop-rust`，涉及前端时加 `npm run build`）全绿后再进入下一阶段。

| 阶段         | 原子 Commit 范围                                                                                             | 核心交付内容                                                                                                                                                                                                                                                                                                                                                   |
| :----------- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Commit 1** | `docs,chore: finalize v0.3.0 orchestration design and bump workspace versions to 0.3.0`                      | 定稿 `docs/DESIGN-V0.3.0-DEV-CONSOLE.md`（写入四大智能编排机制与全环节后台可编辑中心），统一升级根、各活跃子包、`tauri.conf.json`、`Cargo.toml` 版本号至 `0.3.0`                                                                                                                                                                                               |
| **Commit 2** | `feat(domain,ai,storage,sync): add editable orchestration studio, smart decomposer, and v0.3.0 persistence`  | 扩展 `packages/domain`（`Project`、`WorkspaceMember`、`OrchestrationStageConfig`、6 环节默认中文提示词库与模板渲染器、`Task` 正交编排字段、`TaskAuditEvent`、`ProjectDevRule`）、实现 `packages/ai/src/task-decomposer.ts`（含 `writeScope` 重叠自动补 `blockedBy` 锁）、升级 SQLite/IDB v4/导入导出/Sync 协议与 `server/migrations/003_agent_dev_console.sql` |
| **Commit 3** | `feat(api,desktop,cli): add dual-mode /agent/v1 protocol, 4-layer finance isolation, and fastflow-agent CLI` | 实现 Fastify 云端与 Tauri Rust `127.0.0.1` 同构 `/agent/v1/*`（`poll/claim/preflight/progress/heartbeat/ask/deliver/release/rules`）、四重财务物理隔离（`ff_ag_` 禁访账本/同步与密钥脱敏）、自动升档与异构模型路由、本地写盘 Outbox + Tauri 热刷新事件、`scripts/fastflow-agent.mjs` 零依赖 CLI                                                                |
| **Commit 4** | `feat(web): build human-centric dev console, Orchestration Studio modal, and decomposition preview`          | 落地四列研发看板、`[待拍板 N]` 托盘、后台可编辑 **`OrchestrationConfigModal`**（6 环节模型+提示词+变量标签+渲染预览+一键重置）、**`DecompositionPreviewModal`**、人机名册与一键复制 Agent 接入指令、项目研发档案（含 `promptAddendum`）、两行黄金卡片微脉冲与 10 秒抽屉操作台（交付单/拍板卡/中途叮嘱/沉淀规范/审计流）                                        |
| **Commit 5** | `test,docs,release: complete v0.3.0 test suite, sync docs, and package Windows v0.3.0 MSI`                   | 补齐 Vitest 单测与集成测试、Rust `cargo test`、Playwright E2E + `runUnslopAudit` 0 违规，更新 `README.md` 与 `DESIGN.md`，跑通全量门禁，构建 `FastFlow_0.3.0_x64_en-US.msi` 与 `fastflow.exe` 并推送 `origin/main`                                                                                                                                             |

### 9.2 自动化验收矩阵（Release Gate for `v0.3.0`）

| 测试层级                                                    | 验收场景（必须全部自动覆盖）                                                                                                                                                                                                                                                                                                                                                                                                         | 通过标准                                              |
| :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------- |
| **1. 领域与存储单测** (`vitest`)                            | ① `v0.2.0` 旧任务/旧项目/旧成员 JSON 零字段缺失兼容加载；② DAG 环检测 + 上游完成自动解锁多级下游；③ 风险自动升格规则（改迁移/财务文件强制 `high`）；④ SQLite 4 张新表幂等迁移不破坏既有 `fastflow_entities` / `fastflow_receipts`                                                                                                                                                                                                    | `npm run test` 100% 通过                              |
| **2. Rust 桌面回环测试** (`cargo test`)                     | ① 10 线程并发 `claim` 同一任务，严格仅 1 线程成功（200），其余 9 线程返回 `409 ALREADY_CLAIMED`；② `maxConcurrency = 1` 时同项目第 2 张任务返回 `429 PROJECT_CONCURRENCY_LIMIT`，第 1 张交付后第 2 张立即成功；③ 租约过期后 Reaper 自动回退 `week` 并写 `lease_expired`；④ 连续 3 轮失败/打回自动触发 `423 CIRCUIT_BROKEN`；⑤ 携带 `Origin` 头或伪造 `Host` 头被 `403` 拦截；⑥ Agent 写盘后 `fastflow_outbox` 自动生成待同步记录     | `npm run check:desktop-rust` + `cargo test` 100% 通过 |
| **3. 服务端 API 与安全隔离测试** (`vitest` in `server/api`) | ① Agent Token 调用 `/sync/pull`、`/sync/push`、`/ai/parse-ledger` 全部返回 `403 SCOPE_DENIED_FINANCE_ISOLATED`；② `/agent/v1/tasks/:id/context` 响应 JSON 中绝不包含 `monthlyBudget` 或任何 `bill` 字段；③ `poll` 增量游标无变更时 0 数据返回且响应 `<10ms`；④ 人类点击「我来接手」后，原 Agent `heartbeat`/`deliver` 立即返回 `409 LEASE_PREEMPTED_BY_HUMAN`；⑤ 打回并勾选沉淀规范后，下一次 `claim` 自动携带该 `projectRules` 条目 | `server/api` 全量单测与集成测试 100% 通过             |
| **4. 端到端 UI 与 Unslop 视觉门禁** (`playwright`)          | ① Dock 保持严格 6 钮 + `52px` 宽胶囊 + 看板待复核小圆点；② `48px` 单行页头无换行、内容占比 ≥ 88%；③ 完整模拟“建单 → Agent 交付 → 看板进入待复核 → 抽屉 10 秒验收通过 / 打回沉淀规范”；④ 完整模拟“Agent 提歧义 → `[待拍板 1]` 浮现 → 人类快捷拍板 → 计数归零”；⑤ 完整验证 `runUnslopAudit(page)` 零违规（0 渐变、0 毛玻璃、0 重字重、0 原生 `<select>`、0 装饰 Emoji）且 `v0.2.0` 账本/闪念/待办旧用例零回归                          | `npm run test:e2e` 100% 通过                          |
| **5. 联调冒烟测试** (`fastflow-agent` CLI)                  | 启动桌面端或本地 `server/api`，使用 `fastflow-agent` CLI 跑通 `poll → claim → heartbeat → ask → 人类拍板 → claim → deliver → 人类打回并沉淀规范 → rules sync → deliver → 人类验收通过` 全链路闭环                                                                                                                                                                                                                                    | 全流程零报错，桌面 UI 无需手动刷新即实时同步          |

---

## 10. `v0.3.1` 增量增强规范（多轮连续问答 + 中途检查点续写 + 多轮交付增量对比 + 原生 MCP 直连桥）

1. **多轮问答楼层与写码中途检查点（`clarificationThread` / `latestCheckpoint`）**：
   - `POST /agent/v1/tasks/:id/ask` 与 `/preflight (mode: 'ask_human')` 统一汇入多轮问答栈，支持 `phase: 'preflight' | 'mid_coding'` 与 `checkpoint: { workBranch, worktreePath, completedSummary, progressStage }`；
   - 挂起等待人类回复时自动释放租约实现 0-Token 等待，**严格不增加 `retryCount`**，后台 Reaper 自动跳过 `executionState === 'needs_decision'` 任务；
   - 人类回复支持「点选快捷选项 / 纯自由输入 / 选项+自由补充」三合一，写回最新一轮 `ClarificationRound.humanAnswer` 并唤醒下一次 `claim`。
2. **多轮交付历史与增量对照（`deliveryHistory` / `changesSinceLastReject`）**：
   - `POST /agent/v1/tasks/:id/deliver` 自动计算版次 `round`、记录 `changesSinceLastReject` 与 `previousRejectReason`，全量归档进 `deliveryHistory`；
   - 编排提示词引擎新增 `{{clarification_history}}` 与 `{{rejection_history}}` 两个一级变量，并在自定义模板未显式包含占位符时自动安全追加上下文段，杜绝二次/三次唤醒失忆。
3. **零依赖原生 MCP 服务桥（`scripts/fastflow-mcp.mjs`）**：
   - 纯 Node.js 22 标准库实现，自动探测并按原样回复 `Content-Length` 与 NDJSON 双分帧 JSON-RPC 2.0，暴露 6 个原生工具（`fastflow_poll_tasks`、`fastflow_claim_task`、`fastflow_preflight_handshake`、`fastflow_ask_human`、`fastflow_report_progress`、`fastflow_submit_delivery`），仅允许携带 `ff_ag_` Token 访问 `/agent/v1/*`。
