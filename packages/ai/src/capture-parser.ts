import type { BillDirection, TaskPriority } from "@fastflow/domain";

export interface ParsedTaskCapture {
  kind: "task";
  title: string;
  projectQuery: string | null;
  assigneeQuery: string | null;
  priority: TaskPriority;
  dueText: string | null;
}

export interface ParsedBillCapture {
  kind: "bill";
  title: string;
  amount: number;
  direction: BillDirection;
  projectQuery: string | null;
}

export type CaptureIntent = ParsedTaskCapture | ParsedBillCapture;

const BILL_CATEGORIES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["餐饮", ["饭", "餐", "咖啡", "奶茶", "吃", "茶", "外卖"]],
  ["交通", ["打车", "地铁", "加油", "机票", "高铁", "车票", "停车"]],
  ["服务器", ["服务器", "域名", "云", "vps", "带宽", "oss", "cdn", "gpu"]],
  ["工具", ["软件", "订阅", "会员", "api", "额度", "app", "插件"]],
];

export function guessBillCategory(title: string, direction: BillDirection): string {
  const normalized = title.toLowerCase();
  for (const [category, keywords] of BILL_CATEGORIES) {
    if (keywords.some((keyword) => normalized.includes(keyword))) return category;
  }
  return direction === "in" ? "收入" : "其他";
}

function parseBill(input: string): ParsedBillCapture | null {
  const amountMatch = input.match(
    /¥\s*([+-]?\d+(?:\.\d{1,2})?)|([+-]?\d+(?:\.\d{1,2})?)\s*(?:元|块)|([+-]\d+(?:\.\d{1,2})?)(?![\d.])|(?<![\d.])(\d{2,}(?:\.\d{1,2})?)(?![\d.])/,
  );
  if (!amountMatch) return null;
  const rawAmount = amountMatch.slice(1).find(Boolean);
  if (!rawAmount) return null;
  const amount = Math.abs(Number(rawAmount));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const projectQuery = input.match(/#([^\s#@!^]+)/)?.[1] ?? null;
  const title = input
    .replace(amountMatch[0], " ")
    .replace(/#[^\s#@!^]+/g, "")
    .replace(/@[^\s#@!^]+/g, "")
    .replace(/!(高|中|低)/g, "")
    .replace(/\^[^\s#@!^]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const direction: BillDirection = rawAmount.startsWith("+") ? "in" : "out";

  return { kind: "bill", title, amount, direction, projectQuery };
}

export function parseCapture(input: string): CaptureIntent | null {
  const content = input.trim();
  if (!content) return null;
  const bill = parseBill(content);
  if (bill) return bill;

  const priorityMatch = content.match(/!(高|中|低)/)?.[1];
  const priority: TaskPriority =
    priorityMatch === "高" ? "high" : priorityMatch === "中" ? "mid" : priorityMatch === "低" ? "low" : null;
  return {
    kind: "task",
    title: content
      .replace(/#[^\s#@!^]+/g, "")
      .replace(/@[^\s#@!^]+/g, "")
      .replace(/!(高|中|低)/g, "")
      .replace(/\^[^\s#@!^]+/g, "")
      .replace(/\s+/g, " ")
      .trim(),
    projectQuery: content.match(/#([^\s#@!^]+)/)?.[1] ?? null,
    assigneeQuery: content.match(/@([^\s#@!^]+)/)?.[1] ?? null,
    priority,
    dueText: content.match(/\^([^\s#@!^]+)/)?.[1] ?? null,
  };
}
