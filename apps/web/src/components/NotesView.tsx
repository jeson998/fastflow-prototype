import type { Bill, Note, Task } from "@fastflow/domain";
import { ArrowRight, CheckSquare, Pin, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import type { NoteFilterTab } from "../types/workspace";

interface NotesViewProps {
  notes: Note[];
  tasks: Task[];
  bills: Bill[];
  selectedNoteId: string | null;
  onSelectNote: (noteId: string) => void;
  onTogglePin: (note: Note) => void;
  onConvertToTask: (note: Note) => void;
  onConvertToBill: (note: Note) => void;
  onJumpToConverted: (type: "task" | "bill", id: string) => void;
  onFocusCapture: () => void;
}

const NOTE_TABS: { id: NoteFilterTab; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "pinned", label: "已置顶" },
  { id: "inbox", label: "待整理" },
  { id: "converted", label: "已流转" },
];

export function NotesView({
  notes,
  tasks,
  bills,
  selectedNoteId,
  onSelectNote,
  onTogglePin,
  onConvertToTask,
  onConvertToBill,
  onJumpToConverted,
  onFocusCapture,
}: NotesViewProps) {
  const [filterTab, setFilterTab] = useState<NoteFilterTab>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const taskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const billMap = useMemo(() => new Map(bills.map((bill) => [bill.id, bill])), [bills]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const note of notes) {
      for (const tag of note.tags) set.add(tag);
    }
    return [...set];
  }, [notes]);

  const filtered = useMemo(() => {
    return [...notes]
      .filter((note) => {
        if (filterTab === "pinned" && !note.pinned) return false;
        if (filterTab === "inbox" && note.status !== "inbox") return false;
        if (filterTab === "converted" && note.convertedTo.length === 0) return false;
        if (selectedTag && !note.tags.includes(selectedTag)) return false;
        return true;
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, filterTab, selectedTag]);

  return (
    <section className="ff-view-shell" aria-label="闪念箱视图">
      <div className="ff-subbar">
        <div className="ff-segmented" role="tablist" aria-label="闪念筛选">
          {NOTE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterTab === tab.id}
              className={`ff-seg-btn ${filterTab === tab.id ? "is-active" : ""}`}
              onClick={() => setFilterTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="ff-subbar-right">
          {allTags.slice(0, 4).map((tag) => (
            <button
              key={tag}
              type="button"
              className={`ff-filter-chip ${selectedTag === tag ? "is-active" : ""}`}
              onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
            >
              #{tag}
            </button>
          ))}
          <span className="ff-subbar-count ff-mono">{filtered.length} 条</span>
        </div>
      </div>

      <div className="ff-view-scroll ff-notes-scroll">
        <div className="ff-notes-container">
          {filtered.length === 0 ? (
            <div className="ff-empty-block">
              <p className="ff-empty-title">暂无闪念记录</p>
              <button type="button" className="ff-btn-secondary" onClick={onFocusCapture}>
                按 N 记下一条闪念
              </button>
            </div>
          ) : (
            <div className="ff-notes-grid">
              {filtered.map((note) => {
                const isSelected = selectedNoteId === note.id;
                return (
                  <article
                    key={note.id}
                    className={`ff-note-card ${isSelected ? "is-selected" : ""}`}
                    onClick={() => onSelectNote(note.id)}
                  >
                    <div className="ff-note-top">
                      <span className="ff-note-date ff-mono">{note.createdAt.slice(0, 10)}</span>
                      <button
                        type="button"
                        className={`ff-icon-btn-xs ${note.pinned ? "is-pinned" : ""}`}
                        aria-label={note.pinned ? "取消置顶" : "置顶闪念"}
                        title={note.pinned ? "取消置顶" : "置顶"}
                        onClick={(event) => {
                          event.stopPropagation();
                          onTogglePin(note);
                        }}
                      >
                        <Pin size={14} strokeWidth={1.5} />
                      </button>
                    </div>

                    <p className="ff-note-content">{note.content}</p>

                    {note.tags.length > 0 ? (
                      <div className="ff-note-tags">
                        {note.tags.map((tag) => (
                          <span key={tag} className="ff-tag-chip">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {note.convertedTo.length > 0 ? (
                      <div className="ff-provenance-links">
                        {note.convertedTo.map((target) => {
                          const label =
                            target.type === "task"
                              ? (taskMap.get(target.id)?.title ?? "已关联待办")
                              : (billMap.get(target.id)?.title ?? "已关联账单");
                          return (
                            <button
                              key={`${target.type}-${target.id}`}
                              type="button"
                              className="ff-provenance-link-btn"
                              onClick={(event) => {
                                event.stopPropagation();
                                onJumpToConverted(target.type, target.id);
                              }}
                            >
                              <span className="ff-flow-connector" aria-hidden="true" />
                              <span>{target.type === "task" ? "任务" : "账单"}</span>
                              <ArrowRight size={13} strokeWidth={1.5} />
                              <span className="ff-provenance-target-name">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    <div className="ff-note-actions">
                      <button
                        type="button"
                        className="ff-note-action-btn"
                        onClick={(event) => {
                          event.stopPropagation();
                          onConvertToTask(note);
                        }}
                      >
                        <CheckSquare size={14} strokeWidth={1.5} />
                        <span>转为待办</span>
                      </button>
                      <button
                        type="button"
                        className="ff-note-action-btn"
                        onClick={(event) => {
                          event.stopPropagation();
                          onConvertToBill(note);
                        }}
                      >
                        <Wallet size={14} strokeWidth={1.5} />
                        <span>转为账单</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
