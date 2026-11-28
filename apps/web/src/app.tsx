import { createBill, createNote, createTask } from "@fastflow/application";
import { parseCapture } from "@fastflow/ai";
import type { Bill, Note, Task } from "@fastflow/domain";
import {
  IndexedDbBillRepository,
  IndexedDbNoteRepository,
  IndexedDbOutboxRepository,
  IndexedDbRemoteChangeApplier,
  IndexedDbSessionStore,
  IndexedDbSyncCursorStore,
  IndexedDbTaskRepository,
  exportWorkspace,
  importWorkspace,
  initializeIndexedDbStorage,
} from "@fastflow/storage";
import { FastFlowApiClient, syncWorkspace } from "@fastflow/sync";
import type { AuthSession, SyncEntityType } from "@fastflow/sync";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

const taskRepository = new IndexedDbTaskRepository();
const noteRepository = new IndexedDbNoteRepository();
const billRepository = new IndexedDbBillRepository();
const outboxRepository = new IndexedDbOutboxRepository();
const sessionStore = new IndexedDbSessionStore();
const cursorStore = new IndexedDbSyncCursorStore();
const remoteChangeApplier = new IndexedDbRemoteChangeApplier();
const apiUrl = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8787";

type CaptureMode = "task" | "note" | "bill";
type View = "overview" | "tasks" | "board" | "notes" | "ledger" | "settings";

function createId(): string {
  return crypto.randomUUID();
}

export function App() {
  const [mode, setMode] = useState<CaptureMode>("task");
  const [view, setView] = useState<View>("overview");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [captureConfirmed, setCaptureConfirmed] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOptions, setMoreOptions] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [error, setError] = useState("");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [syncStatus, setSyncStatus] = useState("离线本地模式");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadWorkspace() {
    await initializeIndexedDbStorage();
    const [loadedTasks, loadedNotes, loadedBills] = await Promise.all([
      taskRepository.list(),
      noteRepository.list(),
      billRepository.list(),
    ]);
    setTasks(loadedTasks);
    setNotes(loadedNotes);
    setBills(loadedBills);
    const storedSession = await sessionStore.get();
    setSession(storedSession);
    setSyncStatus(storedSession ? "已登录，等待同步" : "离线本地模式");
  }

  async function synchronize(activeSession = session) {
    if (!activeSession) return;
    setSyncStatus("正在同步…");
    try {
      const client = new FastFlowApiClient(apiUrl, () => activeSession.token);
      const result = await syncWorkspace(
        activeSession.workspaceId,
        outboxRepository,
        client,
        cursorStore,
        remoteChangeApplier,
      );
      await loadWorkspace();
      setSyncStatus(`已同步：上传 ${result.sent}，下载 ${result.received}`);
    } catch (reason) {
      setSyncStatus("同步待重试（本地数据已保存）");
      setError(reason instanceof Error ? reason.message : "同步失败");
    }
  }

  async function enqueueChange(entityType: SyncEntityType, entity: Task | Note | Bill) {
    if (!session) return;
    await outboxRepository.enqueue({
      id: createId(),
      workspaceId: session.workspaceId,
      deviceId: session.deviceId,
      entityType,
      entityId: entity.id,
      operation: "upsert",
      version: entity.version,
      payload: entity,
      occurredAt: new Date().toISOString(),
    });
  }

  async function toggleTask(task: Task) {
    const now = new Date().toISOString();
    const updated: Task = {
      ...task,
      completed: !task.completed,
      column: !task.completed ? "done" : null,
      updatedAt: now,
      version: task.version + 1,
      deviceId: session?.deviceId ?? task.deviceId,
    };
    await taskRepository.save(updated);
    setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    await enqueueChange("task", updated);
    void synchronize();
  }

  async function moveTask(task: Task, column: Task["column"]) {
    const updated: Task = {
      ...task,
      column,
      completed: column === "done",
      updatedAt: new Date().toISOString(),
      version: task.version + 1,
      deviceId: session?.deviceId ?? task.deviceId,
    };
    await taskRepository.save(updated);
    setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    await enqueueChange("task", updated);
    void synchronize();
  }

  async function deleteTask(task: Task) {
    await taskRepository.remove(task.id);
    setTasks((current) => current.filter((item) => item.id !== task.id));
    if (session)
      await outboxRepository.enqueue({
        id: createId(),
        workspaceId: session.workspaceId,
        deviceId: session.deviceId,
        entityType: "task",
        entityId: task.id,
        operation: "delete",
        version: task.version + 1,
        payload: null,
        occurredAt: new Date().toISOString(),
      });
    void synchronize();
  }

  async function convertNoteToTask(note: Note) {
    const common = {
      idGenerator: { next: createId },
      clock: { now: () => new Date() },
      deviceId: session?.deviceId ?? null,
    };
    const task = await createTask({ title: note.content, assigneeId: "me" }, { taskRepository, ...common });
    const updatedNote: Note = {
      ...note,
      status: "converted",
      convertedTo: [...note.convertedTo, { type: "task", id: task.id }],
      updatedAt: new Date().toISOString(),
      version: note.version + 1,
      deviceId: session?.deviceId ?? note.deviceId,
    };
    await noteRepository.save(updatedNote);
    setTasks((current) => [task, ...current]);
    setNotes((current) => current.map((item) => (item.id === note.id ? updatedNote : item)));
    await enqueueChange("task", task);
    await enqueueChange("note", updatedNote);
    void synchronize();
  }

  useEffect(() => {
    void loadWorkspace().catch(() => setError("本地数据库初始化失败，请检查浏览器存储权限。"));
  }, []);

  const activeTasks = useMemo(() => tasks.filter((task) => !task.completed), [tasks]);
  const intentPreview = useMemo(() => parseCapture(title), [title]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const parsed = intentPreview;
      if (!parsed) return;
      if (parsed.needsConfirmation && !captureConfirmed) {
        setError("捕获结果存在歧义，请先确认识别类型。");
        return;
      }
      const common = {
        idGenerator: { next: createId },
        clock: { now: () => new Date() },
        deviceId: session?.deviceId ?? null,
      };
      const createOne = async (item: NonNullable<typeof intentPreview>) => {
        if (item.kind === "task") {
          const task = await createTask({ title: item.title || title, assigneeId: "me", priority: item.priority }, { taskRepository, ...common });
          setTasks((current) => [task, ...current]);
          await enqueueChange("task", task);
        } else if (item.kind === "note") {
          const note = await createNote({ content: item.title || title, tags: item.tags }, { noteRepository, ...common });
          setNotes((current) => [note, ...current]);
          await enqueueChange("note", note);
        } else if (item.kind === "bill") {
          const bill = await createBill({ title: item.title || title, amount: Number(amount) || item.amount || 0, direction: item.direction ?? "out", ownerId: "me" }, { billRepository, ...common });
          setBills((current) => [bill, ...current]);
          await enqueueChange("bill", bill);
        }
      };
      if (parsed.kind === "mixed") for (const item of parsed.components) await createOne(item);
      else if (parsed.kind === "task" || parsed.kind === "note" || parsed.kind === "bill") await createOne(parsed);
      else await createOne({ ...parsed, kind: mode, title: title || parsed.title });
      setTitle("");
      setAmount("");
      setCaptureConfirmed(false);
      void synchronize();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "创建任务失败");
    }
  }

  async function handleAuthenticate(event: FormEvent<HTMLFormElement>, action: "register" | "login") {
    event.preventDefault();
    setError("");
    setAuthBusy(true);
    try {
      const client = new FastFlowApiClient(apiUrl, () => null);
      const auth =
        action === "register"
          ? await client.register({
              email: authEmail,
              password: authPassword,
              displayName: displayName || authEmail.split("@")[0] || "FastFlow 用户",
            })
          : await client.login({ email: authEmail, password: authPassword });
      const authorizedClient = new FastFlowApiClient(apiUrl, () => auth.token);
      const device = await authorizedClient.createDevice({ name: "FastFlow Web", platform: "web" });
      const nextSession: AuthSession = { ...auth, deviceId: device.id };
      await sessionStore.set(nextSession);
      setSession(nextSession);
      setSyncStatus("已登录，正在同步…");
      await synchronize(nextSession);
      setAuthPassword("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "登录失败");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (session) {
      try {
        await new FastFlowApiClient(apiUrl, () => session.token).logout();
      } catch {
        /* Local logout remains safe when offline. */
      }
    }
    await sessionStore.clear();
    setSession(null);
    setSyncStatus("离线本地模式");
  }

  async function handleExport() {
    try {
      const snapshot = await exportWorkspace();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
      const anchor = document.createElement("a");
      anchor.href = URL.createObjectURL(blob);
      anchor.download = `fastflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(anchor.href);
    } catch {
      setError("导出备份失败");
    }
  }

  async function handleImport(file: File | undefined) {
    if (!file) return;
    try {
      await importWorkspace(JSON.parse(await file.text()));
      await loadWorkspace();
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "导入备份失败");
    }
  }

  return (
    <main className="app-shell">
      <header>
        <p className="eyebrow">FASTFLOW / FOUNDATION</p>
        <h1>先接住想法，再开始行动。</h1>
        <p className="intro">工程化迁移的第一个可运行闭环：创建任务并保存在浏览器中。</p>
      </header>

      <nav className="app-nav" aria-label="FastFlow navigation">
        {(["overview", "tasks", "board", "notes", "ledger", "settings"] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={view === item ? "selected" : "secondary"}
            onClick={() => setView(item)}
          >
            {{ overview: "概览", tasks: "待办", board: "看板", notes: "闪念", ledger: "账本", settings: "设置" }[item]}
          </button>
        ))}
      </nav>

      <section className="sync-card" aria-label="账户与同步">
        <div>
          <p className="eyebrow">SYNC</p>
          <strong>{session ? session.user.displayName : "尚未登录"}</strong>
          <p className="sync-status">{syncStatus}</p>
        </div>
        {session ? (
          <div className="sync-actions">
            <button type="button" className="secondary" onClick={() => void synchronize()}>
              立即同步
            </button>
            <button type="button" className="text-button" onClick={() => void handleLogout()}>
              退出
            </button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={(event) => void handleAuthenticate(event, "login")}>
            <input
              aria-label="邮箱"
              type="email"
              value={authEmail}
              onChange={(event) => setAuthEmail(event.target.value)}
              placeholder="邮箱"
              required
            />
            <input
              aria-label="密码"
              type="password"
              value={authPassword}
              onChange={(event) => setAuthPassword(event.target.value)}
              placeholder="至少 8 位密码"
              minLength={8}
              required
            />
            <input
              aria-label="显示名称"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="显示名称（注册用）"
            />
            <button disabled={authBusy} type="submit">
              登录
            </button>
            <button
              disabled={authBusy}
              type="button"
              className="secondary"
              onClick={(event) => void handleAuthenticate(event as unknown as FormEvent<HTMLFormElement>, "register")}
            >
              注册
            </button>
          </form>
        )}
      </section>

      <section className="capture-card" aria-labelledby="capture-title">
        <h2 id="capture-title">快速捕捉</h2>
        <form onSubmit={handleSubmit}>
          <fieldset className="capture-type" aria-label="捕捉类型">
            {(["task", "note", "bill"] as const).map((type) => (
              <button
                key={type}
                type="button"
                className={mode === type ? "selected" : ""}
                onClick={() => setMode(type)}
              >
                {{ task: "任务", note: "闪念", bill: "账单" }[type]}
              </button>
            ))}
          </fieldset>
          <label htmlFor="capture-title-input">
            {mode === "note" ? "闪念内容" : mode === "bill" ? "账单描述" : "任务内容"}
          </label>
          <div className="capture-row">
            <input
              id="capture-title-input"
              value={title}
              onChange={(event) => { setTitle(event.target.value); setCaptureConfirmed(false); setError(""); }}
              placeholder={
                mode === "note"
                  ? "例如：下周联系设计师"
                  : mode === "bill"
                    ? "例如：午饭"
                    : "例如：完成 FastFlow 工程化迁移"
              }
              autoFocus
            />
            {mode === "bill" ? (
              <input
                className="amount-input"
                aria-label="金额"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="金额"
              />
            ) : null}
            <button type="submit">{mode === "note" ? "保存闪念" : mode === "bill" ? "记一笔" : "创建任务"}</button>
          </div>
          {intentPreview ? (
            <p className="intent-preview">
              {intentPreview.kind === "bill"
                ? `识别为${intentPreview.direction === "in" ? "收入" : "支出"}：¥${intentPreview.amount}${intentPreview.projectQuery ? ` · #${intentPreview.projectQuery}` : ""}`
                : `识别到任务${intentPreview.priority ? ` · ${intentPreview.priority === "high" ? "高优先级" : intentPreview.priority === "mid" ? "中优先级" : "低优先级"}` : ""}${intentPreview.dueText ? ` · ${intentPreview.dueText}` : ""}`}
              {intentPreview.needsConfirmation ? (
                <button type="button" className="text-button" onClick={() => { setCaptureConfirmed(true); setError(""); }}>
                  确认此分类
                </button>
              ) : null}
            </p>
          ) : null}
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </section>

      {view === "overview" || view === "tasks" ? (
        <section className="task-list" aria-labelledby="task-list-title">
          <div className="section-heading">
            <h2 id="task-list-title">未完成任务</h2>
            <span>{activeTasks.length}</span>
          </div>
          {activeTasks.length === 0 ? (
            <p className="empty">还没有任务。写下一件最重要的事。</p>
          ) : (
            <ul>
              {activeTasks.map((task) => {
                const expanded = expandedTaskId === task.id;
                return (
                  <li className={expanded ? "task-item expanded" : "task-item"} key={task.id}>
                    <button className="task-marker" aria-label={`完成 ${task.title}`} onClick={() => void toggleTask(task)} />
                    <button className="task-main" type="button" aria-expanded={expanded} onClick={() => setExpandedTaskId(expanded ? null : task.id)}>
                      <span>{task.title}</span><small>{expanded ? "隐藏详情⌃" : "展开⌄"}</small>
                    </button>
                    {expanded ? <div className="task-details"><span>状态：进行中</span><span>优先级：{task.priority ?? "普通"}</span><button className="text-button compact" aria-label={`删除 ${task.title}`} onClick={() => void deleteTask(task)}>删除</button></div> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {view === "board" ? (
        <section className="task-list">
          <h2>看板</h2>
          <div className="board-grid">
            {(["backlog", "week", "doing", "review", "done"] as const).map((column) => (
              <div className="board-column" key={column}>
                <h3>
                  {{ backlog: "待排期", week: "本周", doing: "进行中", review: "待验收", done: "已完成" }[column]}
                </h3>
                {tasks
                  .filter((task) => task.column === column)
                  .map((task) => (
                    <div className="board-card" key={task.id}>
                      <span>{task.title}</span>
                      <select
                        aria-label={`移动 ${task.title}`}
                        value={task.column ?? "backlog"}
                        onChange={(event) => void moveTask(task, event.target.value as Task["column"])}
                      >
                        {(["backlog", "week", "doing", "review", "done"] as const).map((target) => (
                          <option key={target} value={target}>
                            {
                              { backlog: "待排期", week: "本周", doing: "进行中", review: "待验收", done: "已完成" }[
                                target
                              ]
                            }
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {view === "notes" ? (
        <section className="task-list">
          <h2>闪念箱</h2>
          {notes.length ? (
            <ul>
              {notes.map((note) => (
                <li key={note.id}>
                  <span>{note.content}</span>
                  {note.status === "inbox" ? (
                    <button className="secondary compact" onClick={() => void convertNoteToTask(note)}>
                      转为任务
                    </button>
                  ) : (
                    <small>已转换</small>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">暂无闪念</p>
          )}
        </section>
      ) : null}

      {view === "ledger" ? (
        <section className="task-list">
          <h2>账本</h2>
          {bills.length ? (
            <ul>
              {bills.map((bill) => (
                <li key={bill.id}>
                  <span>{bill.title}</span>
                  <b>
                    {bill.direction === "in" ? "+" : "-"}¥{bill.amount}
                  </b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">暂无流水</p>
          )}
        </section>
      ) : null}

      <section className="collections" aria-label="闪念和账本">
        <div className="collection">
          <div className="section-heading">
            <h2>闪念箱</h2>
            <span>{notes.length}</span>
          </div>
          {notes.length === 0 ? (
            <p className="empty">还没有闪念。</p>
          ) : (
            notes.slice(0, 3).map((note) => <p key={note.id}>{note.content}</p>)
          )}
        </div>
        <div className="collection">
          <div className="section-heading">
            <h2>账本</h2>
            <span>{bills.length}</span>
          </div>
          {bills.length === 0 ? (
            <p className="empty">还没有流水。</p>
          ) : (
            bills.slice(0, 3).map((bill) => (
              <p key={bill.id}>
                {bill.title}
                <b>−¥{bill.amount}</b>
              </p>
            ))
          )}
        </div>
      </section>

      {view === "settings" ? (
        <section className="data-tools" aria-labelledby="data-tools-title">
          <div>
            <h2 id="data-tools-title">数据与备份</h2>
            <p>数据保存在本机 IndexedDB。导入会替换当前工作区内容。</p>
          </div>
          <div className="data-actions">
            <button type="button" onClick={() => void handleExport()}>
              导出 JSON
            </button>
            <button type="button" className="secondary" onClick={() => fileInputRef.current?.click()}>
              导入 JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(event) => void handleImport(event.target.files?.[0])}
            />
          </div>
        </section>
      ) : null}
    </main>
  );
}
