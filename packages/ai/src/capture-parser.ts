import type { BillDirection, BillFlowType, BillScope, TaskPriority, TaskRecurrence } from "@fastflow/domain";

export type CaptureKind = "task" | "note" | "bill" | "mixed" | "command" | "unknown";

export interface CaptureWorkspaceMemberRef {
  id: string;
  name: string;
  short?: string;
}

export interface CaptureWorkspaceProjectRef {
  id: string;
  name: string;
}

export interface CaptureParseContext {
  todayDate?: string;
  members?: CaptureWorkspaceMemberRef[];
  projects?: CaptureWorkspaceProjectRef[];
}

export interface CaptureFieldConfidence {
  amount: number;
  flowType: number;
  occurredOn: number;
  category: number;
  projectId: number;
  payerId: number;
  account: number;
}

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
  matchedProjectId?: string | null;
  matchedMemberId?: string | null;
  unresolvedPersonMention?: string | null;
  resolvedDate?: string | null;
  fieldConfidence?: CaptureFieldConfidence;
  warnings?: string[];
  priority: TaskPriority;
  startDateText: string | null;
  dueText: string | null;
  estimateHours: number | null;
  isMilestone: boolean;
  recurrence: TaskRecurrence | null;
  amount: number | null;
  direction: BillDirection | null;
  flowType: BillFlowType | null;
  billScope: BillScope | null;
  account: string | null;
  targetAccount: string | null;
  invoiceNo: string | null;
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
  travel: ["\u5dee\u65c5", "\u9152\u5e97", "\u4f4f\u5bbf", "\u51fa\u5dee"],
  transport: [
    "\u6253\u8f66",
    "\u5730\u94c1",
    "\u52a0\u6cb9",
    "\u673a\u7968",
    "\u9ad8\u94c1",
    "\u8f66\u7968",
    "\u505c\u8f66",
    "\u516c\u4ea4",
  ],
  service: ["\u670d\u52a1\u5668", "\u57df\u540d", "\u4e91\u670d\u52a1", "vps", "\u5e26\u5bbd", "oss", "cdn", "gpu"],
  tool: ["\u8f6f\u4ef6", "\u8ba2\u9605", "\u4f1a\u5458", "api", "\u989d\u5ea6", "app", "\u63d2\u4ef6", "figma"],
  office: [
    "\u529e\u516c",
    "\u91c7\u8d2d",
    "\u8017\u6750",
    "\u7269\u4e1a",
    "\u5bbd\u5e26",
    "\u6587\u5177",
    "\u952e\u76d8",
    "\u6253\u5370",
  ],
  outsourcing: ["\u5916\u5305", "\u517c\u804c", "\u987e\u95ee", "\u7ffb\u8bd1"],
  marketing: ["\u63a8\u5e7f", "\u5e7f\u544a", "\u6295\u653e", "\u5e02\u573a", "\u5c55\u4f1a"],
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
    "\u56de\u6b3e",
    "\u6536\u6b3e",
    "\u5c3e\u6b3e",
    "\u9000\u6b3e",
    "\u62a5\u9500",
    "\u57ab\u4ed8",
    "\u8f6c\u8d26",
    "\u5212\u8f6c",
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

const BILL_CATEGORY_CUES: readonly string[] = [
  ...C.food,
  ...C.travel,
  ...C.transport,
  ...C.service,
  ...C.tool,
  ...C.office,
  ...C.outsourcing,
  ...C.marketing,
];

const ACCOUNT_PATTERNS: readonly { pattern: RegExp; canonical: string }[] = [
  { pattern: /\u5bf9\u516c\u8d26\u6237|\u5bf9\u516c|\u516c\u8d26/g, canonical: "\u5bf9\u516c\u8d26\u6237" },
  { pattern: /\u5fae\u4fe1\u652f\u4ed8|\u5fae\u4fe1/g, canonical: "\u5fae\u4fe1\u652f\u4ed8" },
  { pattern: /\u652f\u4ed8\u5b9d/g, canonical: "\u652f\u4ed8\u5b9d" },
  { pattern: /\u4e2a\u4eba\u57ab\u4ed8|\u57ab\u4ed8/g, canonical: "\u4e2a\u4eba\u57ab\u4ed8" },
  { pattern: /\u73b0\u91d1/g, canonical: "\u73b0\u91d1" },
];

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

const CN_DIGITS_MAP: Record<string, number> = {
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

const CN_WEEKDAY_MAP: Record<string, number> = {
  "\u4e00": 1,
  "\u4e8c": 2,
  "\u4e09": 3,
  "\u56db": 4,
  "\u4e94": 5,
  "\u516d": 6,
  "\u65e5": 7,
  "\u5929": 7,
};

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function resolveRelativeChineseDate(
  input: string,
  baseDate = "2026-11-28",
): { date: string; raw: string } | null {
  const weekMatch = input.match(
    /(\u4e0a\u5468|\u8fd9\u5468|\u672c\u5468|\u4e0b\u5468)([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u65e5\u5929])/,
  );
  if (weekMatch && weekMatch[1] && weekMatch[2]) {
    const [y, m, d] = baseDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
    const currentDay = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay(); // 1=Mon..7=Sun
    const targetDay = CN_WEEKDAY_MAP[weekMatch[2]] ?? 1;
    const weekShift = weekMatch[1] === "\u4e0a\u5468" ? -7 : weekMatch[1] === "\u4e0b\u5468" ? 7 : 0;
    const delta = targetDay - currentDay + weekShift;
    return { date: shiftIsoDate(baseDate, delta), raw: weekMatch[0] };
  }
  if (input.includes("\u5927\u524d\u5929")) return { date: shiftIsoDate(baseDate, -3), raw: "\u5927\u524d\u5929" };
  if (input.includes("\u524d\u5929")) return { date: shiftIsoDate(baseDate, -2), raw: "\u524d\u5929" };
  if (input.includes("\u6628\u5929") || input.includes("\u6628\u65e5")) {
    const raw = input.includes("\u6628\u5929") ? "\u6628\u5929" : "\u6628\u65e5";
    return { date: shiftIsoDate(baseDate, -1), raw };
  }
  if (input.includes("\u4eca\u5929") || input.includes("\u4eca\u65e5")) {
    const raw = input.includes("\u4eca\u5929") ? "\u4eca\u5929" : "\u4eca\u65e5";
    return { date: baseDate, raw };
  }
  if (input.includes("\u660e\u5929")) return { date: shiftIsoDate(baseDate, 1), raw: "\u660e\u5929" };
  if (input.includes("\u540e\u5929")) return { date: shiftIsoDate(baseDate, 2), raw: "\u540e\u5929" };
  return null;
}

export function chineseNumber(value: string): number | null {
  const cleaned = value.trim();
  if (!cleaned) return null;

  // Colloquial yuan+jiao form: 两块五 -> 2.5, 三元八 -> 3.8, 十五块五 -> 15.5
  const yuanJiao = cleaned.match(
    /^([\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07]+)[\u5143\u5757]([\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d])$/,
  );
  if (yuanJiao && yuanJiao[1] && yuanJiao[2]) {
    const whole = chineseNumber(yuanJiao[1]);
    const jiao = CN_DIGITS_MAP[yuanJiao[2]];
    if (whole !== null && jiao !== undefined) {
      return Math.round((whole + jiao * 0.1) * 100) / 100;
    }
  }

  if (
    !/[\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u70b9]/.test(
      cleaned,
    )
  ) {
    return null;
  }

  if (cleaned.includes("\u70b9")) {
    const pieces = cleaned.split("\u70b9");
    const whole = pieces[0] ?? "";
    const fraction = pieces[1] ?? "";
    return Number(`${chineseNumber(whole) ?? 0}.${[...fraction].map((char) => CN_DIGITS_MAP[char] ?? 0).join("")}`);
  }

  let total = 0;
  let section = 0;
  let current = 0;
  let lastUnit = 0;
  let sawZero = false;

  for (const char of cleaned) {
    if (CN_DIGITS_MAP[char] !== undefined) {
      const val = CN_DIGITS_MAP[char] ?? 0;
      if (val === 0) {
        sawZero = true;
      } else {
        current = val;
      }
    } else if (char === "\u5341" || char === "\u767e" || char === "\u5343") {
      const unit = { "\u5341": 10, "\u767e": 100, "\u5343": 1000 }[char] ?? 1;
      section += (current || 1) * unit;
      current = 0;
      lastUnit = unit;
      sawZero = false;
    } else if (char === "\u4e07") {
      total += (section + (current || 1)) * 10000;
      section = 0;
      current = 0;
      lastUnit = 10000;
      sawZero = false;
    }
  }

  // Colloquial trailing-unit omission:
  // 四百二 -> 420 (lastUnit=100, current=2, !sawZero => 2*10)
  // 一千五 -> 1500 (lastUnit=1000, current=5, !sawZero => 5*100)
  // 三万八 -> 38000 (lastUnit=10000, current=8, !sawZero => 8*1000)
  // 一百零五 -> 105 (sawZero=true => ones place)
  let tail = current;
  if (current > 0 && !sawZero && lastUnit >= 100) {
    tail = current * (lastUnit / 10);
  }
  const result = total + section + tail;
  return result > 0 ? result : null;
}

function extractInvoiceNo(input: string): { invoiceNo: string; raw: string } | null {
  const match = input.match(
    /(?:\u53d1\u7968\u53f7|\u53d1\u7968|\u5355\u636e\u53f7|\u5355\u636e)\s*(?:#|[:\uff1a])\s*([A-Za-z0-9_-]{3,40})/,
  );
  if (match && match[1]) {
    return { invoiceNo: match[1], raw: match[0] };
  }
  const directMatch = input.match(/(?:\u53d1\u7968\u53f7|\u5355\u636e\u53f7)\s+([A-Za-z0-9_-]{3,40})/);
  if (directMatch && directMatch[1]) {
    return { invoiceNo: directMatch[1], raw: directMatch[0] };
  }
  return null;
}

function extractAccounts(input: string): { account: string | null; targetAccount: string | null } {
  const hits: { index: number; canonical: string }[] = [];
  for (const spec of ACCOUNT_PATTERNS) {
    const regex = new RegExp(spec.pattern.source, "g");
    let m: RegExpExecArray | null;
    while ((m = regex.exec(input)) !== null) {
      hits.push({ index: m.index, canonical: spec.canonical });
    }
  }
  hits.sort((a, b) => a.index - b.index);
  const uniqueOrdered: string[] = [];
  for (const hit of hits) {
    if (!uniqueOrdered.includes(hit.canonical)) {
      uniqueOrdered.push(hit.canonical);
    }
  }
  return {
    account: uniqueOrdered[0] ?? null,
    targetAccount: uniqueOrdered[1] ?? null,
  };
}

function maskNonAmountNumbers(input: string): string {
  const mask = (segment: string) => " ".repeat(segment.length);
  return (
    input
      // Mask invoice / receipt numbers (发票#INV-202611, 发票号:123456, 单据#001)
      .replace(
        /(?:\u53d1\u7968\u53f7|\u53d1\u7968|\u5355\u636e\u53f7|\u5355\u636e)\s*(?:#|[:\uff1a]|\s)\s*[A-Za-z0-9_-]{3,40}/g,
        mask,
      )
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

function extractAmount(input: string): {
  amount: number;
  raw: string;
  direction: BillDirection;
  flowType: BillFlowType;
  reimbursable: boolean;
  isColloquialChinese: boolean;
} | null {
  const masked = maskNonAmountNumbers(input);
  const explicit = masked.match(
    /[\u00a5\uffe5]\s*([+-]?\d+(?:\.\d{1,2})?)|([+-]?\d+(?:\.\d{1,2})?)\s*(?:\u5143|\u5757|\u4eba\u6c11\u5e01)/i,
  );
  // Colloquial yuan+jiao form: 两块五 / 三元八 / 十五块五
  const yuanJiaoMatch = masked.match(
    /([\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07]+[\u5143\u5757][\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d])/,
  );
  const chineseExplicit = masked.match(
    /([\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u70b9]+)\s*(?:\u5143|\u5757|\u4eba\u6c11\u5e01)/,
  );
  const signed = masked.match(/(?:^|\s)([+-])\s*(\d+(?:\.\d{1,2})?)(?![\d.])/);
  const plain = masked.match(/(?<![\d.A-Za-z])(\d+(?:\.\d{1,2})?)(?![\d.A-Za-z])/);
  const lower = input.toLowerCase();
  const hasMoneyOrCategoryCue =
    C.bill.some((cue) => lower.includes(cue)) || BILL_CATEGORY_CUES.some((cue) => lower.includes(cue));
  // Bare Chinese compound numbers (>= 10, containing 十/百/千/万) when bill cue present: e.g. "花了四百二", "尾款一万二", "打车一千五"
  const chineseBare = hasMoneyOrCategoryCue
    ? masked.match(
        /([\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341][\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u70b9]*[\u5341\u767e\u5343\u4e07][\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u5343\u4e07\u70b9]*)/,
      )
    : null;

  const match =
    explicit ?? yuanJiaoMatch ?? chineseExplicit ?? signed ?? (hasMoneyOrCategoryCue ? (plain ?? chineseBare) : null);
  if (!match) return null;

  const matchedText = match[0].trim();
  const isChineseMatch = match === yuanJiaoMatch || match === chineseExplicit || match === chineseBare;
  const raw =
    match === signed
      ? `${match[1]}${match[2]}`
      : match[1] && /^[-+]?\d/.test(match[1])
        ? match[1]
        : (match[2] ?? matchedText);
  const amount = isChineseMatch ? chineseNumber(match[1] ?? matchedText) : Number(raw.replace(/[^\d.]/g, ""));
  if (!amount || !Number.isFinite(amount)) return null;

  const hasTransferCue = /\u5185\u90e8\u8f6c\u8d26|\u8f6c\u8d26|\u5212\u8f6c/.test(input);
  const hasIncomeCue =
    /\u6536\u5165|\u5230\u8d26|\u6536\u5230|\u56de\u6b3e|\u6536\u6b3e|\u5de5\u8d44|\u9000\u6b3e|\u5c3e\u6b3e|\u9884\u4ed8\u6b3e/.test(
      input,
    );
  const hasReimburseCue = /\u62a5\u9500|\u57ab\u4ed8|\u57ab\u7684/.test(input);
  const isPositiveSigned = match === signed ? signed[1] === "+" : raw.startsWith("+");

  let flowType: BillFlowType;
  let direction: BillDirection;
  if (hasTransferCue && !isPositiveSigned) {
    flowType = "transfer";
    direction = "out";
  } else if (isPositiveSigned || (hasIncomeCue && !hasReimburseCue)) {
    flowType = "income";
    direction = "in";
  } else if (hasReimburseCue) {
    flowType = "reimbursement";
    direction = "out";
  } else {
    flowType = "expense";
    direction = "out";
  }

  return {
    amount: Math.abs(amount),
    raw: matchedText,
    direction,
    flowType,
    reimbursable: flowType === "reimbursement",
    isColloquialChinese: isChineseMatch,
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

function metadata(input: string, invoiceRaw: string | null) {
  const withoutInvoice = invoiceRaw ? input.replace(invoiceRaw, " ") : input;
  const tags = [...withoutInvoice.matchAll(/(?:^|\s)#([^\s#@!^,;]+)/g)]
    .map((match) => match[1])
    .filter((tag): tag is string => Boolean(tag));
  const isMilestone = tags.includes("\u91cc\u7a0b\u7891") || /(?:^|\s)\u91cc\u7a0b\u7891\s*[:\uff1a]/.test(input);
  const projectQuery = tags.find((tag) => tag !== "\u91cc\u7a0b\u7891") ?? null;
  const assigneeQuery = withoutInvoice.match(/@([^\s#@!^,;]+)/)?.[1] ?? null;
  const priorityWord = withoutInvoice.match(/!(\u9ad8|\u4e2d|\u4f4e|\u7d27\u6025|\u91cd\u8981)/)?.[1];
  const priority: TaskPriority =
    priorityWord === "\u9ad8" || priorityWord === "\u7d27\u6025" || priorityWord === "\u91cd\u8981"
      ? "high"
      : priorityWord === "\u4e2d"
        ? "mid"
        : priorityWord === "\u4f4e"
          ? "low"
          : null;
  const dateRange = extractDateRange(input);
  const dueText = dateRange ? dateRange.dueText : (withoutInvoice.match(/\^([^\s#@!^,;]+)/)?.[1] ?? null);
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
    invoiceRaw: string | null;
    isMilestone: boolean;
    recurrenceKeyword: string | null;
  },
): string {
  let cleaned = input
    .replace(options.invoiceRaw ?? /(?!x)x/, " ")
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
      .replace(/(?:^|\s)(?:\u62a5\u9500|\u57ab\u4ed8)(?=\s|$)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (withoutFlag) cleaned = withoutFlag;
  }
  return cleaned;
}

export function guessBillCategory(title: string, direction: BillDirection, flowType?: BillFlowType | null): string {
  if (flowType === "transfer") return "\u5185\u90e8\u8f6c\u8d26";
  const t = title.toLowerCase();
  if (direction === "in" || flowType === "income") {
    if (/\u56de\u6b3e|\u5c3e\u6b3e|\u9884\u4ed8\u6b3e|\u6536\u6b3e|\u7ed3\u7b97|\u9879\u76ee/.test(t)) {
      return "\u9879\u76ee\u56de\u6b3e";
    }
    return "\u6536\u5165";
  }
  if (C.travel.some((k) => t.includes(k))) return "\u5dee\u65c5";
  if (C.food.some((k) => t.includes(k))) return "\u9910\u996e";
  if (C.transport.some((k) => t.includes(k))) return "\u4ea4\u901a";
  if (C.service.some((k) => t.includes(k))) return "\u670d\u52a1\u8d39";
  if (C.tool.some((k) => t.includes(k))) return "\u5de5\u5177";
  if (C.office.some((k) => t.includes(k))) return "\u529e\u516c";
  if (C.outsourcing.some((k) => t.includes(k))) return "\u5916\u5305";
  if (C.marketing.some((k) => t.includes(k))) return "\u5e02\u573a\u63a8\u5e7f";
  return "\u5176\u4ed6";
}

function inferBillScope(input: string, projectQuery: string | null, flowType: BillFlowType): BillScope | null {
  if (projectQuery) return "project";
  if (
    /\u516c\u8d26|\u56e2\u961f|\u5bf9\u516c|\u62a5\u9500|\u516c\u53f8/.test(input) ||
    flowType === "reimbursement" ||
    flowType === "transfer"
  ) {
    return "team";
  }
  if (/\u4e2a\u4eba/.test(input)) return "personal";
  return null;
}

function fuzzyMatchEntities(
  input: string,
  explicitProjectQuery: string | null,
  explicitAssigneeQuery: string | null,
  context?: CaptureParseContext,
): {
  matchedProjectId: string | null;
  projectQuery: string | null;
  projectConfidence: number;
  matchedMemberId: string | null;
  assigneeQuery: string | null;
  payerConfidence: number;
  unresolvedPersonMention: string | null;
  warnings: string[];
} {
  const warnings: string[] = [];
  const projects = context?.projects ?? [];
  const members = context?.members ?? [];

  let matchedProjectId: string | null = null;
  let projectQuery = explicitProjectQuery;
  let projectConfidence = 0.55;

  if (explicitProjectQuery) {
    const q = explicitProjectQuery.toLowerCase();
    const hit = projects.find((p) => p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase()));
    if (hit) {
      matchedProjectId = hit.id;
      projectConfidence = 0.96;
    } else {
      projectConfidence = 0.65;
    }
  } else if (projects.length > 0) {
    const lower = input.toLowerCase();
    const fuzzy = projects.find((p) => {
      const name = p.name.toLowerCase();
      if (lower.includes(name)) return true;
      if (name.length >= 2 && lower.includes(name.slice(0, 2))) return true;
      return false;
    });
    if (fuzzy) {
      matchedProjectId = fuzzy.id;
      projectQuery = fuzzy.name;
      projectConfidence = 0.68;
    }
  }

  let matchedMemberId: string | null = null;
  let assigneeQuery = explicitAssigneeQuery;
  let payerConfidence = 0.6;
  let unresolvedPersonMention: string | null = null;

  if (explicitAssigneeQuery) {
    const q = explicitAssigneeQuery.toLowerCase();
    const hit = members.find((m) => m.name.toLowerCase().includes(q) || (m.short && m.short === explicitAssigneeQuery));
    if (hit) {
      matchedMemberId = hit.id;
      payerConfidence = 0.96;
    } else {
      payerConfidence = 0.55;
      unresolvedPersonMention = explicitAssigneeQuery;
      warnings.push(`未在团队成员中找到「${explicitAssigneeQuery}」，请手动确认经手人`);
    }
  } else if (members.length > 0) {
    const fullHit = members.find((m) => input.includes(m.name));
    if (fullHit) {
      matchedMemberId = fullHit.id;
      assigneeQuery = fullHit.name;
      payerConfidence = 0.85;
    } else {
      // Colloquial surname mentions: 老陈 / 小苏 / 阿周 / 老张垫的
      const nicknameMatch = input.match(
        /(?:[\u8001\u5c0f\u963f])([\u4e00-\u9fa5])(?:\u57ab|\u4ed8|\u62a5|\u652f|\u4e70|\u8bf7|\u51fa|\u7ed9|\u7684|\s|$)/,
      );
      if (nicknameMatch && nicknameMatch[1]) {
        const surname = nicknameMatch[1];
        const mention = nicknameMatch[0].slice(0, 2);
        const bySurname = members.find((m) => m.name.startsWith(surname) || m.short === surname);
        if (bySurname) {
          matchedMemberId = bySurname.id;
          assigneeQuery = bySurname.name;
          payerConfidence = 0.68;
        } else {
          unresolvedPersonMention = mention;
          payerConfidence = 0.45;
          warnings.push(`未在团队成员中找到「${mention}」，请手动确认经手人`);
        }
      }
    }
  }

  return {
    matchedProjectId,
    projectQuery,
    projectConfidence,
    matchedMemberId,
    assigneeQuery,
    payerConfidence,
    unresolvedPersonMention,
    warnings,
  };
}

function segmentResult(rawText: string, context?: CaptureParseContext): CaptureResult {
  const input = normalize(rawText);
  const invoiceInfo = extractInvoiceNo(input);
  const meta = metadata(input, invoiceInfo?.raw ?? null);
  const amount = extractAmount(input);
  const accounts = extractAccounts(input);
  const relativeDate = resolveRelativeChineseDate(input, context?.todayDate);
  const fuzzy = fuzzyMatchEntities(input, meta.projectQuery, meta.assigneeQuery, context);
  const title = cleanTitle(input, amount?.raw ?? null, Boolean(amount?.reimbursable), {
    dateRangeRaw: meta.dateRangeRaw,
    estimateRaw: meta.estimateRaw,
    invoiceRaw: invoiceInfo?.raw ?? null,
    isMilestone: meta.isMilestone,
    recurrenceKeyword: meta.recurrenceKeyword,
  });
  const billScore = amount
    ? 5 +
      C.bill.filter((cue) => input.includes(cue)).length +
      (guessBillCategory(title, amount.direction, amount.flowType) !== "\u5176\u4ed6" ? 2 : 0)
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
  const resolvedAccount = amount
    ? (accounts.account ?? (amount.flowType === "reimbursement" ? "\u4e2a\u4eba\u57ab\u4ed8" : null))
    : null;
  const resolvedTargetAccount = amount && amount.flowType === "transfer" ? accounts.targetAccount : null;
  const category = amount ? guessBillCategory(title, amount.direction, amount.flowType) : null;

  const fieldConfidence: CaptureFieldConfidence = {
    amount: amount ? (amount.isColloquialChinese ? 0.86 : 0.95) : 0.2,
    flowType: amount ? (amount.flowType === "reimbursement" || amount.flowType === "income" ? 0.9 : 0.84) : 0.5,
    occurredOn: relativeDate ? 0.92 : meta.dueText ? 0.9 : 0.78,
    category: category && category !== "\u5176\u4ed6" ? 0.86 : 0.62,
    projectId: fuzzy.projectConfidence,
    payerId: fuzzy.payerConfidence,
    account: accounts.account ? 0.94 : amount?.flowType === "reimbursement" ? 0.85 : 0.7,
  };

  return {
    kind: winner,
    title,
    confidence,
    needsConfirmation,
    rawText,
    projectQuery: fuzzy.projectQuery,
    assigneeQuery: fuzzy.assigneeQuery,
    matchedProjectId: fuzzy.matchedProjectId,
    matchedMemberId: fuzzy.matchedMemberId,
    unresolvedPersonMention: fuzzy.unresolvedPersonMention,
    resolvedDate: relativeDate?.date ?? null,
    fieldConfidence,
    warnings: fuzzy.warnings,
    priority: meta.priority,
    startDateText: meta.startDateText,
    dueText: meta.dueText ?? relativeDate?.raw ?? null,
    estimateHours: meta.estimateHours,
    isMilestone: meta.isMilestone,
    recurrence: meta.recurrence,
    amount: amount?.amount ?? null,
    direction: amount?.direction ?? null,
    flowType: amount?.flowType ?? null,
    billScope: amount ? inferBillScope(input, fuzzy.projectQuery, amount.flowType) : null,
    account: resolvedAccount,
    targetAccount: resolvedTargetAccount,
    invoiceNo: invoiceInfo?.invoiceNo ?? null,
    category,
    reimbursable: amount?.reimbursable ?? false,
    tags: meta.tags,
    alternatives,
    components: [],
    command: null,
    parserVersion: "v2",
  };
}

export function parseCapture(input: string, context?: CaptureParseContext): CaptureResult | null {
  const rawText = input.trim();
  if (!rawText) return null;
  if (rawText.startsWith("/"))
    return {
      ...segmentResult(rawText, context),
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
      const components = clauses.map((clause) => segmentResult(clause, context));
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
  const components = parts.length > 1 ? parts.map((part) => segmentResult(part, context)) : [];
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
  return segmentResult(rawText, context);
}
