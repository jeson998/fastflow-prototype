import { useState } from "react";
import type { LedgerPeriodMode } from "../types/workspace";
import { formatMoney, formatNetMoney } from "../utils/format";

export interface MonthlyCashflowPoint {
  periodKey: string;
  selectMonthKey: string;
  label: string;
  income: number;
  expense: number;
}

interface CashflowChartProps {
  series: MonthlyCashflowPoint[];
  activePeriodKey: string;
  periodMode: LedgerPeriodMode;
  onSelectMonth: (monthKey: string) => void;
}

export function CashflowChart({ series, activePeriodKey, periodMode, onSelectMonth }: CashflowChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const maxValue = Math.max(1000, ...series.flatMap((point) => [point.income, point.expense]));
  const step = maxValue > 50000 ? 20000 : maxValue > 20000 ? 10000 : 5000;
  const niceMax = Math.ceil(maxValue / step) * step;
  const ticks = [0, 0.5, 1].map((ratio) => Math.round(niceMax * ratio));

  const focusPoint =
    series.find((item) => item.periodKey === hoveredKey) ??
    series.find((item) => item.periodKey === activePeriodKey) ??
    series[series.length - 1];

  const focusNet = focusPoint ? focusPoint.income - focusPoint.expense : 0;

  const chartWidth = 600;
  const chartHeight = 148;
  const padLeft = 54;
  const padRight = 16;
  const padTop = 14;
  const padBottom = 26;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const slotWidth = plotWidth / Math.max(1, series.length);

  function yFor(value: number): number {
    return padTop + plotHeight - (value / niceMax) * plotHeight;
  }

  function formatAxisTick(value: number): string {
    if (value === 0) return "¥0";
    if (value >= 10000) return `¥${(value / 1000).toFixed(0)}k`;
    return `¥${value}`;
  }

  return (
    <div className="ff-chart-card" aria-label={periodMode === "quarter" ? "季度现金流趋势图" : "月度现金流趋势图"}>
      <div className="ff-chart-head">
        <div>
          <h2 className="ff-section-title">{periodMode === "quarter" ? "季度现金流" : "月度现金流"}</h2>
          <p className="ff-chart-sub">
            {focusPoint ? (
              <>
                <span>{focusPoint.label}</span>
                <span className="ff-dot-sep">·</span>
                <span className="ff-mono ff-ink-positive">入 {formatMoney(focusPoint.income)}</span>
                <span className="ff-dot-sep">·</span>
                <span className="ff-mono">出 {formatMoney(focusPoint.expense)}</span>
                <span className="ff-dot-sep">·</span>
                <span className={`ff-mono ${focusNet >= 0 ? "ff-ink-positive" : "ff-ink-negative"}`}>
                  净 {formatNetMoney(focusNet)}
                </span>
              </>
            ) : periodMode === "quarter" ? (
              "近 4 季度收支对比"
            ) : (
              "近 5 个月收支对比"
            )}
          </p>
        </div>

        <div className="ff-chart-legend" aria-hidden="true">
          <span className="ff-legend-item">
            <span className="ff-legend-swatch is-income" />
            <span>收入</span>
          </span>
          <span className="ff-legend-item">
            <span className="ff-legend-swatch is-expense" />
            <span>{periodMode === "quarter" ? "往季支出" : "往月支出"}</span>
          </span>
          <span className="ff-legend-item">
            <span className="ff-legend-swatch is-active" />
            <span>{periodMode === "quarter" ? "当季支出" : "当月支出"}</span>
          </span>
        </div>
      </div>

      <svg
        className="ff-cashflow-svg"
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        role="img"
        aria-label={periodMode === "quarter" ? "近四个季度收入与支出对比柱图" : "近五个月收入与支出对比柱图"}
      >
        {ticks.map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={chartWidth - padRight}
                y1={y}
                y2={y}
                stroke="var(--ff-border-subtle)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="var(--ff-ink-muted)"
                fontSize="12"
                fontFamily="var(--ff-font-mono)"
              >
                {formatAxisTick(tick)}
              </text>
            </g>
          );
        })}

        {series.map((point, index) => {
          const centerX = padLeft + slotWidth * index + slotWidth / 2;
          const barWidth = Math.min(22, Math.max(12, slotWidth * 0.22));
          const gap = 4;
          const isCurrent = point.periodKey === activePeriodKey;
          const isHovered = point.periodKey === hoveredKey;
          const incomeH = Math.max(point.income > 0 ? 3 : 0, (point.income / niceMax) * plotHeight);
          const expenseH = Math.max(point.expense > 0 ? 3 : 0, (point.expense / niceMax) * plotHeight);
          const incomeY = padTop + plotHeight - incomeH;
          const expenseY = padTop + plotHeight - expenseH;

          return (
            <g
              key={point.periodKey}
              className="ff-chart-bar-group"
              data-period-key={point.periodKey}
              onMouseEnter={() => setHoveredKey(point.periodKey)}
              onMouseLeave={() => setHoveredKey(null)}
              onClick={() => onSelectMonth(point.selectMonthKey)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={centerX - slotWidth / 2 + 4}
                y={padTop}
                width={slotWidth - 8}
                height={plotHeight + padBottom}
                rx="6"
                fill={isCurrent ? "var(--ff-accent-soft)" : isHovered ? "var(--ff-bg-raised)" : "transparent"}
                opacity={isCurrent ? 0.55 : isHovered ? 0.5 : 0}
              />
              <rect
                x={centerX - barWidth - gap / 2}
                y={incomeY}
                width={barWidth}
                height={incomeH}
                rx="3"
                fill="var(--ff-positive)"
                opacity={isCurrent || isHovered ? 0.92 : 0.56}
              />
              <rect
                x={centerX + gap / 2}
                y={expenseY}
                width={barWidth}
                height={expenseH}
                rx="3"
                fill={isCurrent ? "var(--ff-accent)" : "var(--ff-ink-secondary)"}
                opacity={isCurrent ? 0.96 : isHovered ? 0.65 : 0.4}
              />
              <text
                x={centerX}
                y={chartHeight - 6}
                textAnchor="middle"
                fill={isCurrent ? "var(--ff-ink-primary)" : "var(--ff-ink-muted)"}
                fontSize="12"
                fontWeight={isCurrent ? 500 : 400}
                fontFamily="var(--ff-font-mono)"
              >
                {point.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
