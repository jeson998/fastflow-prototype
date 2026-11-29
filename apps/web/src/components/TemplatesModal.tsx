import { ArrowRight, Clock, GitBranch, LayoutTemplate, Link2, Trash2, X } from "lucide-react";
import { BUILT_IN_TEMPLATES } from "../data/templates";
import type { TaskTemplate } from "../types/workspace";

interface TemplatesModalProps {
  open: boolean;
  customTemplates: TaskTemplate[];
  onClose: () => void;
  onApplyTemplate: (template: TaskTemplate) => void;
  onDeleteTemplate: (templateId: string) => void;
}

export function TemplatesModal({
  open,
  customTemplates,
  onClose,
  onApplyTemplate,
  onDeleteTemplate,
}: TemplatesModalProps) {
  if (!open) return null;

  const allTemplates = [...BUILT_IN_TEMPLATES, ...customTemplates];

  return (
    <div
      className="ff-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="任务编排模板库"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ff-templates-modal">
        <div className="ff-templates-head">
          <div className="ff-templates-title-group">
            <LayoutTemplate size={16} strokeWidth={1.5} className="ff-muted-icon" />
            <h2>任务编排模板库</h2>
            <span className="ff-column-count ff-mono">{allTemplates.length}</span>
          </div>
          <button type="button" className="ff-icon-btn-sm" aria-label="关闭模板库" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="ff-templates-body">
          {allTemplates.map((template) => {
            const totalHours = template.tasks.reduce((sum, item) => sum + (item.estimateHours ?? 0), 0);
            const hasChain = template.tasks.some((item) => (item.blockedByIndices?.length ?? 0) > 0);
            return (
              <article key={template.id} data-template-id={template.id} className="ff-template-card">
                <div className="ff-template-card-head">
                  <div className="ff-template-card-meta">
                    <span className="ff-template-category">{template.category}</span>
                    <h3 className="ff-template-name">{template.name}</h3>
                  </div>

                  <div className="ff-template-card-actions">
                    {!template.builtIn ? (
                      <button
                        type="button"
                        className="ff-icon-btn-sm ff-danger-icon"
                        aria-label={`删除模板 ${template.name}`}
                        onClick={() => onDeleteTemplate(template.id)}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ff-btn-primary"
                      onClick={() => {
                        onApplyTemplate(template);
                        onClose();
                      }}
                    >
                      <span>一键实例化</span>
                      <ArrowRight size={14} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                <p className="ff-template-desc">{template.description}</p>

                <div className="ff-template-stats ff-mono">
                  <span>{template.tasks.length} 条任务</span>
                  {totalHours > 0 ? (
                    <>
                      <span className="ff-dot-sep">·</span>
                      <span className="ff-inline-icon-text">
                        <Clock size={12} strokeWidth={1.5} />
                        <span>共 {totalHours}h</span>
                      </span>
                    </>
                  ) : null}
                  {hasChain ? (
                    <>
                      <span className="ff-dot-sep">·</span>
                      <span className="ff-inline-icon-text">
                        <GitBranch size={12} strokeWidth={1.5} />
                        <span>含自动依赖链</span>
                      </span>
                    </>
                  ) : null}
                </div>

                <ol className="ff-template-steps">
                  {template.tasks.map((item, idx) => (
                    <li key={`${template.id}-step-${idx}`} className="ff-template-step-row">
                      <span className="ff-template-step-idx ff-mono">{idx + 1}</span>
                      {item.isMilestone ? <span className="ff-milestone-diamond" aria-hidden="true" /> : null}
                      <span className="ff-template-step-title">{item.title}</span>
                      {(item.blockedByIndices?.length ?? 0) > 0 ? (
                        <span className="ff-template-step-dep ff-mono">
                          <Link2 size={12} strokeWidth={1.5} />
                          <span>依赖 #{item.blockedByIndices!.map((i) => i + 1).join(",")}</span>
                        </span>
                      ) : null}
                      <span className="ff-template-step-day ff-mono">
                        D+{item.startOffsetDays}
                        {item.dueOffsetDays > item.startOffsetDays ? `~${item.dueOffsetDays}` : ""}
                        {item.estimateHours ? ` · ${item.estimateHours}h` : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
