import type { BillDirection, TaskPriority, TaskRecurrence } from "@fastflow/domain";

export type CaptureKind = "task" | "note" | "bill" | "mixed" | "command" | "unknown";
export interface CaptureCandidate {
  kind: "task" | "note" | "bill";
  title: string;
  confidence: number;
  reason: string[];
}
export interface CaptureResult {
  kind: CaptureKind;
  title: string;
  confidence: number;
  needsConfirmation: boolean;
  rawText: string;
  projectQuery: string | null;
  assigneeQuery: string | null;
  priority: TaskPriority;
  startDateText: string | null;
  dueText: string | null;
  estimateHours: number | null;
  isMilestone: boolean;
  recurrence: TaskRecurrence | null;
  amount: number | null;
  direction: BillDirection | null;
  category: string | null;
  reimbursable: boolean;
  tags: string[];
  alternatives: CaptureCandidate[];
  components: CaptureResult[];
  command: string | null;
  parserVersion: "v2";
}

const C = {
  food: [
    "\u996d",
    "\u9910",
    "\u5496\u5561",
    "\u5976\u8336",
    "\u996e\u6599",
    "\u5916\u5356",
    "\u65e9\u9910",
    "\u5348\u9910",
    "\u665a\u9910",
    "\u805a\u9910",
    "\u56e2\u5efa",
  ],
  transport: [
    "\u6253\u8f66",
    "\u5730\u94c1",
    "\u52a0\u6cb9",
    "\u673a\u7968",
    "\u9ad8\u94c1",
    "\u8f66\u7968",
    "\u505c\u8f66",
    "\u516c\u4ea4",
    "\u5dee\u65c5",
  ],
  service: ["\u670d\u52a1\u5668", "\u57df\u540d", "\u4e91\u670d\u52a1", "vps", "\u5e26\u5bbd", "oss", "cdn", "gpu"],
  tool: ["\u8f6f\u4ef6", "\u8ba2\u9605", "\u4f1a\u5458", "api", "\u989d\u5ea6", "app", "\u63d2\u4ef6"],
  task: [
    "\u63d0\u9192",
    "\u5b89\u6392",
    "\u8ddf\u8fdb",
    "\u786e\u8ba4",
    "\u53d1\u9001",
    "\u6574\u7406",
    "\u5b8c\u6210",
    "\u5904\u7406",
    "\u8054\u7cfb",
    "\u63d0\u4ea4",
    "\u4fee\u590d",
    "\u521b\u5efa",
    "\u51c6\u5907",
    "\u9884\u7ea6",
    "\u56de\u590d",
    "\u66f4\u65b0",
    "\u68c0\u67e5",
    "\u8bbe\u8ba1",
    "\u5f00\u53d1",
    "\u4e0b\u5468",
    "\u660e\u5929",
    "\u540c\u6b65",
    "\u6838\u5bf9",
    "\u8bc4\u5ba1",
    "\u590d\u76d8",
  ],
  note: [
    "\u60f3\u6cd5",
    "\u7075\u611f",
    "\u60f3\u5230",
    "\u53d1\u73b0",
    "\u89c2\u5bdf",
    "\u5ba2\u6237\u8bf4",
    "\u7528\u6237\u53cd\u9988",
    "\u503c\u5f97\u8bb0\u5f55",
    "\u8bb0\u4e00\u4e0b",
    "\u5907\u5fd8",
  ],
  bill: [
    "\u82b1",
    "\u4e70",
    "\u652f\u4ed8",
    "\u4ed8\u6b3e",
    "\u652f\u51fa",
    "\u6536\u5165",
    "\u5230\u8d26",
    "\u6536\u5230",
    "\u9000\u6b3e",
    "\u62a5\u9500",
    "\u7eed\u8d39",
    "\u8d26\u5355",
    "\u8d39\u7528",
    "\u5de5\u8d44",
    "\u6d88\u8d39",
    "\u5143",
    "\u5757",
    "\u4eba\u6c11\u5e01",
    "\u00a5",
    "\uffe5",
  ],
} as const;

const BILL_CATEGORY_CUES: readonly string[] = [...C.food, ...C.transport, ...C.service, ...C.tool];

function pad2(value: string | number): string {
  return String(Number(value)).padStart(2, "0");
}

function normalize(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\uff0c]/g, ",")
    .replace(/[\u3002\uff01\uff1f]/g, ".")
    .replace(/[\uff1b]/g, ";")
    .replace(/\s+/g, " ")
    .trim();
}

function chineseNumber(value: string): number | null {
  if (
    !/[\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u70b9]/.test(
      value,
    )
  )
    return null;
  const digit: Record<string, number> = {
    "\u96f6": 0,
    "\u3007": 0,
    "\u4e00": 1,
    "\u4e8c": 2,
    "\u4e24": 2,
    "\u4e09": 3,
    "\u56db": 4,
    "\u4e94": 5,
    "\u516d": 6,
    "\u4e03": 7,
    "\u516b": 8,
    "\u4e5d": 9,
  };
  if (value.includes("\u70b9")) {
    const pieces = value.split("\u70b9");
    const whole = pieces[0] ?? "";
    const fraction = pieces[1] ?? "";
    return Number(`${chineseNumber(whole) ?? 0}.${[...fraction].map((char) => digit[char] ?? 0).join("")}`);
  }
  let total = 0;
  let section = 0;
  let current = 0;
  for (const char of value) {
    if (digit[char] !== undefined) current = digit[char] ?? 0;
    else if (char === "\u5341" || char === "\u767e" || char === "\u5343") {
      section += (current || 1) * ({ "\u5341": 10, "\u767e": 100, "\u5343": 1000 }[char] ?? 1);
      current = 0;
    } else if (char === "\u4e07") {
      total += (section + current) * 10000;
      section = 0;
      current = 0;
    }
  }
  return total + section + current || null;
}

function maskNonAmountNumbers(input: string): string {
  const mask = (segment: string) => " ".repeat(segment.length);
  return (
    input
      // Mask estimate hours (~2h, ~1.5h, ~4小时, ~1天)
      .replace(/~\s*\d+(?:\.\d+)?\s*(?:hrs?|hours?|h|\u5c0f\u65f6|\u5929)/gi, mask)
      // Mask date ranges (12月1日-12月5日, 12-01~12-05, 12/01~12/05)
      .replace(
        /(?:\^)?\d{1,2}\u6708\d{1,2}[\u65e5\u53f7]?\s*(?:-|~|\uff5e|\u81f3|\u5230)\s*\d{1,2}\u6708\d{1,2}[\u65e5\u53f7]?/g,
        mask,
      )
      .replace(/(?:\^)?\d{1,2}[-/]\d{1,2}\s*(?:~|\uff5e|\u81f3|\u5230)\s*\d{1,2}[-/]\d{1,2}/g, mask)
      // Mask metadata tokens (#project, @member, ^dueDate) so numbers in tags/dates never leak
      .replace(/[#@^][^\s#@!^,;]+/g, mask)
      // Mask ISO/slash/dash dates such as 2026-11-28, 2026/11/28, 11-28, 11/28
      .replace(/\b\d{4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?\b/g, mask)
      .replace(/\b\d{1,2}[-/]\d{1,2}\b/g, mask)
      // Mask quarters, versions, phases, and Chinese ordinals (Q4, v2.1, P0, 第3周, 第 2 期)
      .replace(
        /(?:\u7b2c|[QqVvPp]\s*)\d+(?:\.\d+)*(?:\s*(?:\u5468|\u671f|\u7248|\u5929|\u6b21|\u6761|\u9879|\u4e2a|\u5b63\u5ea6))?/g,
        mask,
      )
      // Mask numbers attached to temporal, duration, percentage, or counting units
      .replace(
        /(?<![\d.])\d+(?:\.\d+)?\s*(?:\u5e74|\u6708\u4efd|\u6708|\u65e5|\u53f7|\u5468|\u661f\u671f|\u5b63\u5ea6|\u70b9|\u65f6|\u5c0f\u65f6|\u5206\u949f|\u5206|\u79d2|\u5929|\u665a|\u4e2a|\u9879|\u6761|\u7b14|\u4efd|\u6b21|\u4eba|\u4f4d|\u540d|\u9875|\u7248|\u671f|\u697c|\u5c42|\u53f0|\u4ef6|\u5957|\u5f20|\u672c|\u7ec4|\u6298|%)/g,
        mask,
      )
  );
}

function extractAmount(
  input: string,
): { amount: number; raw: string; direction: BillDirection; reimbursable: boolean } | null {
  const masked = maskNonAmountNumbers(input);
  const explicit = masked.match(
    /[\u00a5\uffe5]\s*([+-]?\d+(?:\.\d{1,2})?)|([+-]?\d+(?:\.\d{1,2})?)\s*(?:\u5143|\u5757|\u4eba\u6c11\u5e01)/i,
  );
  const chinese = masked.match(
    /([\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u70b9]+)\s*(?:\u5143|\u5757|\u4eba\u6c11\u5e01)/,
  );
  const signed = masked.match(/(?:^|\s)([+-])\s*(\d+(?:\.\d{1,2})?)(?![\d.])/);
  const plain = masked.match(/(?<![\d.A-Za-z])(\d+(?:\.\d{1,2})?)(?![\d.A-Za-z])/);
  const lower = input.toLowerCase();
  const hasMoneyOrCategoryCue =
    C.bill.some((cue) => lower.includes(cue)) || BILL_CATEGORY_CUES.some((cue) => lower.includes(cue));
  const match = explicit ?? chinese ?? signed ?? (hasMoneyOrCategoryCue ? plain : null);
  if (!match) return null;

  const matchedText = match[0].trim();
  const raw =
    match === signed
      ? `${match[1]}${match[2]}`
      : match[1] && /^[-+]?\d/.test(match[1])
        ? match[1]
        : (match[2] ?? matchedText);
  const amount = chinese ? chineseNumber(chinese[1] ?? "") : Number(raw.replace(/[^\d.]/g, ""));
  if (!amount || !Number.isFinite(amount)) return null;

  const hasIncomeCue =
    /\u6536\u5165|\u5230\u8d26|\u6536\u5230|\u5de5\u8d44|\u9000\u6b3e|\u5c3e\u6b3e|\u9884\u4ed8\u6b3e/.test(input);
  const hasReimburseCue = /\u62a5\u9500/.test(input);
  const direction: BillDirection =
    match === signed ? (signed[1] === "+" ? "in" : "out") : raw.startsWith("+") || hasIncomeCue ? "in" : "out";

  return {
    amount: Math.abs(amount),
    raw: matchedText,
    direction,
    reimbursable: hasReimburseCue && direction === "out",
  };
}

function extractDateRange(input: string): { startDateText: string; dueText: string; raw: string } | null {
  const cnRange = input.match(
    /(?:\^)?(\d{1,2})\u6708(\d{1,2})[\u65e5\u53f7]?\s*(?:-|~|\uff5e|\u81f3|\u5230)\s*(\d{1,2})\u6708(\d{1,2})[\u65e5\u53f7]?/,
  );
  if (cnRange) {
    return {
      startDateText: `${pad2(cnRange[1]!)}-${pad2(cnRange[2]!)}`,
      dueText: `${pad2(cnRange[3]!)}-${pad2(cnRange[4]!)}`,
      raw: cnRange[0],
    };
  }
  const numRange = input.match(/(?:\^)?(\d{1,2})[-/](\d{1,2})\s*(?:~|\uff5e|\u81f3|\u5230)\s*(\d{1,2})[-/](\d{1,2})/);
  if (numRange) {
    return {
      startDateText: `${pad2(numRange[1]!)}-${pad2(numRange[2]!)}`,
      dueText: `${pad2(numRange[3]!)}-${pad2(numRange[4]!)}`,
      raw: numRange[0],
    };
  }
  return null;
}

function extractEstimateHours(input: string): { hours: number; raw: string } | null {
  const match = input.match(/~\s*(\d+(?:\.\d+)?)\s*(hrs?|hours?|h|\u5c0f\u65f6|\u5929)/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = (match[2] ?? "").toLowerCase();
  const hours = unit === "\u5929" ? Math.round(value * 8 * 10) / 10 : Math.round(value * 10) / 10;
  return { hours, raw: match[0] };
}

function extractRecurrence(input: string): { recurrence: TaskRecurrence; keyword: string } | null {
  if (input.includes("\u6bcf\u5929"))
    return { recurrence: { frequency: "daily", interval: 1 }, keyword: "\u6bcf\u5929" };
  if (input.includes("\u6bcf\u5468"))
    return { recurrence: { frequency: "weekly", interval: 1 }, keyword: "\u6bcf\u5468" };
  if (input.includes("\u6bcf\u6708"))
    return { recurrence: { frequency: "monthly", interval: 1 }, keyword: "\u6bcf\u6708" };
  return null;
}

function metadata(input: string) {
  const tags = [...input.matchAll(/(?:^|\s)#([^\s#@!^,;]+)/g)]
    .map((match) => match[1])
    .filter((tag): tag is string => Boolean(tag));
  const isMilestone = tags.includes("\u91cc\u7a0b\u7891") || /(?:^|\s)\u91cc\u7a0b\u7891\s*[:\uff1a]/.test(input);
  const projectQuery = tags.find((tag) => tag !== "\u91cc\u7a0b\u7891") ?? null;
  const assigneeQuery = input.match(/@([^\s#@!^,;]+)/)?.[1] ?? null;
  const priorityWord = input.match(/!(\u9ad8|\u4e2d|\u4f4e|\u7d27\u6025|\u91cd\u8981)/)?.[1];
  const priority: TaskPriority =
    priorityWord === "\u9ad8" || priorityWord === "\u7d27\u6025" || priorityWord === "\u91cd\u8981"
      ? "high"
      : priorityWord === "\u4e2d"
        ? "mid"
        : priorityWord === "\u4f4e"
          ? "low"
          : null;
  const dateRange = extractDateRange(input);
  const dueText = dateRange ? dateRange.dueText : (input.match(/\^([^\s#@!^,;]+)/)?.[1] ?? null);
  const startDateText = dateRange ? dateRange.startDateText : null;
  const estimate = extractEstimateHours(input);
  const recurrenceInfo = extractRecurrence(input);

  return {
    projectQuery,
    assigneeQuery,
    priority,
    startDateText,
    dueText,
    dateRangeRaw: dateRange?.raw ?? null,
    estimateHours: estimate?.hours ?? null,
    estimateRaw: estimate?.raw ?? null,
    isMilestone,
    recurrence: recurrenceInfo?.recurrence ?? null,
    recurrenceKeyword: recurrenceInfo?.keyword ?? null,
    tags: tags.filter((tag) => tag !== "\u91cc\u7a0b\u7891"),
  };
}

function cleanTitle(
  input: string,
  amountRaw: string | null,
  stripStandaloneReimburse: boolean,
  options: {
    dateRangeRaw: string | null;
    estimateRaw: string | null;
    isMilestone: boolean;
    recurrenceKeyword: string | null;
  },
): string {
  let cleaned = input
    .replace(amountRaw ?? /(?!x)x/, " ")
    .replace(options.dateRangeRaw ?? /(?!x)x/, " ")
    .replace(options.estimateRaw ?? /(?!x)x/, " ")
    .replace(/#[^\s#@!^,;]+/g, "")
    .replace(/@[^\s#@!^,;]+/g, "")
    .replace(/!(\u9ad8|\u4e2d|\u4f4e|\u7d27\u6025|\u91cd\u8981)/g, "")
    .replace(/\^[^\s#@!^,;]+/g, "")
    .replace(
      /^(\u82b1\u4e86|\u82b1\u8d39|\u652f\u4ed8\u4e86|\u4ed8\u6b3e|\u652f\u51fa|\u6536\u5165|\u6536\u5230|\u5230\u8d26)\s*/g,
      "",
    );

  if (options.isMilestone) {
    cleaned = cleaned.replace(/(?:^|\s)\u91cc\u7a0b\u7891\s*[:\uff1a]\s*/g, " ");
  }

  if (options.recurrenceKeyword) {
    const standalone = cleaned
      .replace(new RegExp(`(?:^|\\s)${options.recurrenceKeyword}(?=\\s|$)`, "g"), " ")
      .replace(/\s+/g, " ")
      .trim();
    if (standalone) cleaned = standalone;
  }

  cleaned = cleaned
    .replace(/\s+/g, " ")
    .replace(/^[,;.\u3001]\s*|[,;.\u3001]\s*$/g, "")
    .trim();

  if (stripStandaloneReimburse) {
    const withoutFlag = cleaned
      .replace(/(?:^|\s)\u62a5\u9500(?=\s|$)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (withoutFlag) cleaned = withoutFlag;
  }
  return cleaned;
}

export function guessBillCategory(title: string, direction: BillDirection): string {
  const t = title.toLowerCase();
  if (C.food.some((k) => t.includes(k))) return "\u9910\u996e";
  if (C.transport.some((k) => t.includes(k))) return "\u4ea4\u901a";
  if (C.service.some((k) => t.includes(k))) return "\u670d\u52a1\u8d39";
  if (C.tool.some((k) => t.includes(k))) return "\u5de5\u5177";
  return direction === "in" ? "\u6536\u5165" : "\u5176\u4ed6";
}

function segmentResult(rawText: string): CaptureResult {
  const input = normalize(rawText);
  const meta = metadata(input);
  const amount = extractAmount(input);
  const title = cleanTitle(input, amount?.raw ?? null, Boolean(amount?.reimbursable), {
    dateRangeRaw: meta.dateRangeRaw,
    estimateRaw: meta.estimateRaw,
    isMilestone: meta.isMilestone,
    recurrenceKeyword: meta.recurrenceKeyword,
  });
  const billScore = amount
    ? 5 +
      C.bill.filter((cue) => input.includes(cue)).length +
      (guessBillCategory(title, "out") !== "\u5176\u4ed6" ? 2 : 0)
    : 0;
  const taskScore =
    C.task.filter((cue) => input.includes(cue)).length +
    (meta.priority ? 1 : 0) +
    (meta.dueText ? 1 : 0) +
    (meta.startDateText ? 1 : 0) +
    (meta.estimateHours !== null ? 1 : 0) +
    (meta.isMilestone ? 1 : 0) +
    (meta.recurrence ? 1 : 0) +
    (meta.projectQuery || meta.assigneeQuery ? 1 : 0);
  const noteScore =
    C.note.filter((cue) => input.includes(cue)).length + (input.includes("\u8bb0\u5f55\u4e00\u4e0b") ? 1 : 0);
  const scores = [
    { kind: "bill" as const, score: billScore },
    { kind: "task" as const, score: taskScore },
    { kind: "note" as const, score: noteScore },
  ].sort((a, b) => b.score - a.score);
  const first = scores[0] ?? { kind: "task" as const, score: 0 };
  const second = scores[1] ?? { kind: "note" as const, score: 0 };
  const hasTaskMetadata =
    Boolean(meta.priority) ||
    Boolean(meta.dueText) ||
    Boolean(meta.startDateText) ||
    meta.estimateHours !== null ||
    meta.isMilestone ||
    Boolean(meta.recurrence);
  const winner =
    noteScore > 0 && !amount && !C.task.some((cue) => input.includes(cue)) && !hasTaskMetadata
      ? "note"
      : first.score > 0
        ? first.kind
        : "task";
  const total = scores.reduce((sum, item) => sum + item.score, 0) || 1;
  const confidence = Math.min(0.99, Math.max(0.35, first.score / total + (first.score - second.score) * 0.08));
  const alternatives = scores
    .slice(1)
    .filter((item) => item.score > 0)
    .map((item) => ({
      kind: item.kind,
      title,
      confidence: Math.min(0.9, item.score / total),
      reason: [
        item.kind === "bill"
          ? "amount-or-money-cue"
          : item.kind === "note"
            ? "idea-or-memory-cue"
            : "action-or-due-date-cue",
      ],
    }));
  const noSignal = first.score === 0;
  const needsConfirmation =
    noSignal && winner === "task"
      ? false
      : confidence < 0.62 || first.score <= 1 || (alternatives[0]?.confidence ?? 0) > confidence - 0.12;
  return {
    kind: winner,
    title,
    confidence,
    needsConfirmation,
    rawText,
    projectQuery: meta.projectQuery,
    assigneeQuery: meta.assigneeQuery,
    priority: meta.priority,
    startDateText: meta.startDateText,
    dueText: meta.dueText,
    estimateHours: meta.estimateHours,
    isMilestone: meta.isMilestone,
    recurrence: meta.recurrence,
    amount: amount?.amount ?? null,
    direction: amount?.direction ?? null,
    category: amount ? guessBillCategory(title, amount.direction) : null,
    reimbursable: amount?.reimbursable ?? false,
    tags: meta.tags,
    alternatives,
    components: [],
    command: null,
    parserVersion: "v2",
  };
}

export function parseCapture(input: string): CaptureResult | null {
  const rawText = input.trim();
  if (!rawText) return null;
  if (rawText.startsWith("/"))
    return {
      ...segmentResult(rawText),
      kind: "command",
      command: rawText.slice(1).split(/\s+/)[0]?.toLowerCase() ?? "",
      confidence: 0.99,
      needsConfirmation: false,
    };

  const normalized = normalize(rawText);
  if (normalized.includes(";")) {
    const clauses = normalized
      .split(/;+/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (clauses.length > 1) {
      const components = clauses.map(segmentResult);
      return {
        ...(components[0] as CaptureResult),
        kind: "mixed",
        title: rawText,
        components,
        needsConfirmation: false,
        confidence: 0.92,
      };
    }
  }

  const parts = normalized
    .split(/(?:[,;]+|(?<!\d)\.(?!\d)|(?:\u7136\u540e|\u5e76\u4e14|\u63a5\u7740|\u53e6\u5916))/)
    .map((part) => part.trim())
    .filter(Boolean);
  const components = parts.length > 1 ? parts.map(segmentResult) : [];
  const hasBill = components.some((item) => item.kind === "bill" && item.amount !== null);
  const hasAction = components.some((item) => item.kind === "task");
  if (hasBill && hasAction)
    return {
      ...(components[0] as CaptureResult),
      kind: "mixed",
      title: rawText,
      components,
      needsConfirmation: false,
      confidence: 0.9,
    };
  return segmentResult(rawText);
}
