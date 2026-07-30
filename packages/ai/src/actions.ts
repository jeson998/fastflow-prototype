export type CaptureAction =
  | {
      type: "create_task";
      title: string;
      priority: "high" | "mid" | "low" | null;
      dueText: string | null;
      projectQuery: string | null;
    }
  | { type: "create_note"; content: string }
  | { type: "create_bill"; title: string; amount: number; direction: "in" | "out"; projectQuery: string | null };

export function validateCaptureAction(value: unknown): CaptureAction | null {
  if (!value || typeof value !== "object") return null;
  const action = value as Record<string, unknown>;
  if (action.type === "create_note" && typeof action.content === "string" && action.content.trim())
    return { type: "create_note", content: action.content.trim() };
  if (
    action.type === "create_task" &&
    typeof action.title === "string" &&
    action.title.trim() &&
    (action.priority === null || action.priority === "high" || action.priority === "mid" || action.priority === "low")
  )
    return {
      type: "create_task",
      title: action.title.trim(),
      priority: action.priority,
      dueText: typeof action.dueText === "string" ? action.dueText : null,
      projectQuery: typeof action.projectQuery === "string" ? action.projectQuery : null,
    };
  if (
    action.type === "create_bill" &&
    typeof action.title === "string" &&
    action.title.trim() &&
    typeof action.amount === "number" &&
    Number.isFinite(action.amount) &&
    action.amount > 0 &&
    (action.direction === "in" || action.direction === "out")
  )
    return {
      type: "create_bill",
      title: action.title.trim(),
      amount: action.amount,
      direction: action.direction,
      projectQuery: typeof action.projectQuery === "string" ? action.projectQuery : null,
    };
  return null;
}
