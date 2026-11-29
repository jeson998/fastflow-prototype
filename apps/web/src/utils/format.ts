import type { BillDirection, BillFlowType, TaskRecurrence } from "@fastflow/domain";
import { shiftDateByDays } from "@fastflow/domain";

export const DEMO_TODAY = "2026-11-28";
export const DEMO_MONTH = "2026-11";

const moneyFormatter = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.abs(amount) : 0;
  return `¥${moneyFormatter.format(safe)}`;
}

export function formatSignedMoney(amount: number, direction: BillDirection, flowType?: BillFlowType | null): string {
  if (flowType === "transfer") {
    return formatMoney(amount);
  }
  const sign = direction === "in" || flowType === "income" ? "+" : "\u2212";
  return `${sign}${formatMoney(amount)}`;
}

export function formatNetMoney(net: number): string {
  if (net < 0) return `\u2212${formatMoney(Math.abs(net))}`;
  return formatMoney(net);
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  if (!year || !month) return monthKey;
  return `${year}年${Number(month)}月`;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const date = new Date(Number(yearStr || 2026), Number(monthStr || 11) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function getQuarterKeyFromMonth(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr || 2026);
  const month = Number(monthStr || 11);
  const quarter = Math.floor((Math.max(1, Math.min(12, month)) - 1) / 3) + 1;
  return `${year}-Q${quarter}`;
}

export function formatQuarterLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr || 2026);
  const month = Number(monthStr || 11);
  const quarter = Math.floor((Math.max(1, Math.min(12, month)) - 1) / 3) + 1;
  return `${year}年 Q${quarter}`;
}

export function getQuarterMonths(monthKey: string): string[] {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr || 2026);
  const month = Number(monthStr || 11);
  const startMonth = Math.floor((Math.max(1, Math.min(12, month)) - 1) / 3) * 3 + 1;
  return [0, 1, 2].map((offset) => `${year}-${String(startMonth + offset).padStart(2, "0")}`);
}

export function shiftQuarter(monthKey: string, deltaQuarters: number): string {
  return shiftMonth(monthKey, deltaQuarters * 3);
}

export function formatDueBadge(dueDate: string | null): { text: string; overdue: boolean; isToday: boolean } | null {
  if (!dueDate) return null;
  if (dueDate === DEMO_TODAY) return { text: "今天", overdue: false, isToday: true };
  if (dueDate < DEMO_TODAY) {
    return { text: `${dueDate.slice(5)} 逾期`, overdue: true, isToday: false };
  }
  const tomorrow = "2026-11-29";
  if (dueDate === tomorrow) return { text: "明天", overdue: false, isToday: false };
  return { text: dueDate.slice(5), overdue: false, isToday: false };
}

export function formatDateGroupLabel(dateStr: string): string {
  if (dateStr === DEMO_TODAY) return `${dateStr.slice(5)} · 今天`;
  if (dateStr === "2026-11-27") return `${dateStr.slice(5)} · 昨天`;
  return dateStr;
}

export function resolveDueTextToDate(dueText: string | null): string | null {
  if (!dueText) return null;
  if (dueText.includes("今天")) return DEMO_TODAY;
  if (dueText.includes("明天")) return "2026-11-29";
  if (dueText.includes("后天")) return "2026-11-30";
  if (dueText.includes("周五") || dueText.includes("下周")) return "2026-12-04";
  const md = dueText.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (md) {
    return `2026-${String(md[1]).padStart(2, "0")}-${String(md[2]).padStart(2, "0")}`;
  }
  const ymd = dueText.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${String(ymd[2]).padStart(2, "0")}-${String(ymd[3]).padStart(2, "0")}`;
  }
  return DEMO_TODAY;
}

const WEEKDAY_CN = ["日", "一", "二", "三", "四", "五", "六"] as const;

export function getDateRangeDays(
  startYmd: string,
  count: number,
): { ymd: string; day: number; month: number; weekday: string; isWeekend: boolean }[] {
  const result: { ymd: string; day: number; month: number; weekday: string; isWeekend: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    const ymd = shiftDateByDays(startYmd, i);
    const [y, m, d] = ymd.split("-").map(Number);
    const date = new Date(Date.UTC(y || 2026, (m || 11) - 1, d || 1));
    const dow = date.getUTCDay();
    result.push({
      ymd,
      month: m || 11,
      day: d || 1,
      weekday: WEEKDAY_CN[dow] ?? "",
      isWeekend: dow === 0 || dow === 6,
    });
  }
  return result;
}

export function diffDays(startYmd: string, endYmd: string): number {
  const [y1, m1, d1] = startYmd.split("-").map(Number);
  const [y2, m2, d2] = endYmd.split("-").map(Number);
  const t1 = Date.UTC(y1 || 2026, (m1 || 11) - 1, d1 || 1);
  const t2 = Date.UTC(y2 || 2026, (m2 || 11) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86_400_000);
}

export function formatRecurrenceLabel(recurrence: TaskRecurrence | null | undefined): string | null {
  if (!recurrence) return null;
  if (recurrence.frequency === "daily") return "每天";
  if (recurrence.frequency === "weekly") return "每周";
  return "每月";
}

export function formatEstimateHours(hours: number | null | undefined): string | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return null;
  return `${hours}h`;
}

export function formatCommentTime(iso: string): string {
  if (!iso) return "";
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (match) return `${match[2]}-${match[3]} ${match[4]}:${match[5]}`;
  return iso.slice(0, 16).replace("T", " ");
}
