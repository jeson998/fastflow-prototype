import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO_TODAY } from "../utils/format";

interface DatePickerPopoverProps {
  value: string | null;
  onChange: (nextDate: string | null) => void;
  label?: string;
  placeholder?: string;
  dialogLabel?: string;
  clearLabel?: string;
  align?: "left" | "right";
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

function formatYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseYmd(dateStr: string): { year: number; monthIndex: number } {
  const [y, m] = dateStr.split("-");
  return {
    year: Number(y) || 2026,
    monthIndex: Math.max(0, Math.min(11, (Number(m) || 11) - 1)),
  };
}

export function DatePickerPopover({
  value,
  onChange,
  label = "截止日期",
  placeholder = "未设排期",
  dialogLabel = "选择截止日期",
  clearLabel = "清除截止排期",
  align = "right",
}: DatePickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const initial = parseYmd(value ?? DEMO_TODAY);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.monthIndex);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) cells.push(day);
    return cells;
  }, [viewYear, viewMonth]);

  function stepMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  function pickDate(next: string | null) {
    onChange(next);
    setOpen(false);
  }

  const quickPresets: { label: string; date: string | null }[] = [
    { label: "今天", date: DEMO_TODAY },
    { label: "明天", date: "2026-11-29" },
    { label: "下周一", date: "2026-11-30" },
    { label: "下周五", date: "2026-12-04" },
  ];

  return (
    <div className="ff-datepicker-wrap" ref={containerRef}>
      <button
        type="button"
        className="ff-datepicker-trigger"
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          const base = parseYmd(value ?? DEMO_TODAY);
          setViewYear(base.year);
          setViewMonth(base.monthIndex);
          setOpen((prev) => !prev);
        }}
      >
        <Calendar size={14} strokeWidth={1.5} className="ff-muted-icon" />
        <span className={value ? "ff-mono" : "ff-muted-text"}>{value ?? placeholder}</span>
        {value ? (
          <span
            role="button"
            tabIndex={0}
            className="ff-datepicker-clear"
            aria-label={`清除${label}`}
            onClick={(event) => {
              event.stopPropagation();
              pickDate(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                pickDate(null);
              }
            }}
          >
            <X size={12} strokeWidth={1.5} />
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          className={`ff-datepicker-popover ${align === "left" ? "is-align-left" : ""}`}
          role="dialog"
          aria-label={dialogLabel}
        >
          <div className="ff-datepicker-presets">
            {quickPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`ff-option-chip ${value === preset.date ? "is-active" : ""}`}
                onClick={() => pickDate(preset.date)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="ff-datepicker-nav">
            <button type="button" className="ff-icon-btn-xs" aria-label="上一月" onClick={() => stepMonth(-1)}>
              <ChevronLeft size={14} strokeWidth={1.5} />
            </button>
            <span className="ff-mono ff-datepicker-month">
              {viewYear}年{viewMonth + 1}月
            </span>
            <button type="button" className="ff-icon-btn-xs" aria-label="下一月" onClick={() => stepMonth(1)}>
              <ChevronRight size={14} strokeWidth={1.5} />
            </button>
          </div>

          <div className="ff-datepicker-grid">
            {WEEKDAYS.map((dayName) => (
              <span key={dayName} className="ff-datepicker-weekday">
                {dayName}
              </span>
            ))}
            {calendarCells.map((day, index) => {
              if (day === null) return <span key={`empty-${index}`} />;
              const ymd = formatYmd(viewYear, viewMonth, day);
              const isSelected = value === ymd;
              const isToday = ymd === DEMO_TODAY;
              return (
                <button
                  key={ymd}
                  type="button"
                  className={`ff-datepicker-day ff-mono ${isSelected ? "is-selected" : ""} ${isToday ? "is-today" : ""}`}
                  onClick={() => pickDate(ymd)}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {value ? (
            <button type="button" className="ff-datepicker-clear-row" onClick={() => pickDate(null)}>
              {clearLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
