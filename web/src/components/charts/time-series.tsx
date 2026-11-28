"use client";

import { useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useElementWidth } from "@/hooks/use-element-width";
import { SERIES_FILL, formatTick, formatValue, niceScale } from "./chart-utils";
import type { SeriesColor, ValueFormat } from "./chart-utils";

export type TimeSeries = { label: string; color: SeriesColor; values: number[] };

type Props = {
  /** One label per data position, e.g. "Nov 14". */
  labels: string[];
  series: TimeSeries[];
  kind: "line" | "area" | "bars";
  format?: ValueFormat;
  height?: number;
  /** Sentence describing the chart for screen readers. */
  ariaLabel: string;
};

const MARGIN = { top: 12, right: 12, bottom: 26, left: 44 };

/**
 * Line, area or thin-bar chart over time. Hovering (or focusing and using the arrow
 * keys) shows a crosshair and one tooltip listing every series at that position.
 */
export function TimeSeriesChart({ labels, series, kind, format = "number", height = 240, ariaLabel }: Props) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const count = labels.length;
  const plotWidth = Math.max(10, width - MARGIN.left - MARGIN.right);
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const dataMax = Math.max(0, ...series.flatMap((item) => item.values));
  const scale = niceScale(dataMax);
  const compactTicks = scale.max >= 10_000 || (format === "money" && scale.max >= 1_000_000);
  const band = plotWidth / Math.max(1, count);
  const xAt = (index: number) =>
    kind === "bars" ? MARGIN.left + band * (index + 0.5) : MARGIN.left + (count <= 1 ? plotWidth / 2 : (plotWidth * index) / (count - 1));
  const yAt = (value: number) => MARGIN.top + plotHeight - (value / scale.max) * plotHeight;

  const ticks: number[] = [];
  for (let value = 0; value <= scale.max + scale.step / 2; value += scale.step) ticks.push(value);
  const labelEvery = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotWidth / 72))));

  const indexFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left - MARGIN.left;
    const index = kind === "bars" ? Math.floor(x / band) : Math.round((x / plotWidth) * (count - 1));
    return Math.max(0, Math.min(count - 1, index));
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "ArrowRight") setActive((value) => Math.min(count - 1, (value ?? -1) + 1));
    else if (event.key === "ArrowLeft") setActive((value) => Math.max(0, (value ?? count) - 1));
    else if (event.key === "Escape") setActive(null);
    else return;
    event.preventDefault();
  };

  const barWidth = Math.max(2, Math.min(24, (band - 2) / Math.max(1, series.length)));
  const tooltipLeft = active === null ? 0 : Math.max(70, Math.min(width - 70, xAt(active)));

  return (
    <div ref={ref} className="relative w-full min-w-0 overflow-hidden select-none">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        className="block touch-pan-y rounded-lg"
        onPointerMove={(event) => setActive(indexFromPointer(event))}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((value) => value ?? count - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={yAt(tick)}
              y2={yAt(tick)}
              stroke={tick === 0 ? "var(--color-chart-axis)" : "var(--color-chart-grid)"}
              strokeWidth={1}
            />
            <text
              x={MARGIN.left - 8}
              y={yAt(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-chart-ink text-[11px] tabular-nums"
            >
              {formatTick(tick, format, compactTicks)}
            </text>
          </g>
        ))}

        {labels.map((label, index) =>
          index % labelEvery === 0 ? (
            <text
              key={index}
              x={xAt(index)}
              y={height - 8}
              textAnchor={index === 0 && kind !== "bars" ? "start" : "middle"}
              className="fill-chart-ink text-[11px]"
            >
              {label}
            </text>
          ) : null,
        )}

        {active !== null && kind !== "bars" ? (
          <line
            x1={xAt(active)}
            x2={xAt(active)}
            y1={MARGIN.top}
            y2={MARGIN.top + plotHeight}
            stroke="var(--color-chart-axis)"
            strokeWidth={1}
          />
        ) : null}
        {active !== null && kind === "bars" ? (
          <rect
            x={MARGIN.left + band * active}
            y={MARGIN.top}
            width={band}
            height={plotHeight}
            fill="var(--color-ink)"
            opacity={0.04}
          />
        ) : null}

        {series.map((item, seriesIndex) => {
          const color = SERIES_FILL[item.color];
          if (kind === "bars") {
            const groupWidth = barWidth * series.length + 2 * (series.length - 1);
            return (
              <g key={item.label}>
                {item.values.map((value, index) => {
                  const top = yAt(value);
                  const barHeight = MARGIN.top + plotHeight - top;
                  if (barHeight <= 0) return null;
                  const x = xAt(index) - groupWidth / 2 + seriesIndex * (barWidth + 2);
                  const radius = Math.min(4, barWidth / 2, barHeight);
                  // Rounded at the data end, square at the baseline.
                  const path = `M${x} ${top + barHeight}V${top + radius}Q${x} ${top} ${x + radius} ${top}H${
                    x + barWidth - radius
                  }Q${x + barWidth} ${top} ${x + barWidth} ${top + radius}V${top + barHeight}Z`;
                  return <path key={index} d={path} fill={color} opacity={active === null || active === index ? 1 : 0.55} />;
                })}
              </g>
            );
          }
          const points = item.values.map((value, index) => `${xAt(index)},${yAt(value)}`);
          const line = `M${points.join("L")}`;
          const lastIndex = item.values.length - 1;
          return (
            <g key={item.label}>
              {kind === "area" && count > 1 ? (
                <path
                  d={`${line}L${xAt(lastIndex)},${yAt(0)}L${xAt(0)},${yAt(0)}Z`}
                  fill={color}
                  opacity={0.1}
                />
              ) : null}
              <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <circle
                cx={xAt(active ?? lastIndex)}
                cy={yAt(item.values[active ?? lastIndex] ?? 0)}
                r={4}
                fill={color}
                stroke="var(--color-surface)"
                strokeWidth={2}
              />
            </g>
          );
        })}
      </svg>

      {active !== null ? (
        <div
          role="status"
          style={{ left: tooltipLeft }}
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] shadow-pop"
        >
          <p className="text-[11px] whitespace-nowrap text-muted">{labels[active]}</p>
          {series.map((item) => (
            <p key={item.label} className="flex items-center gap-2 whitespace-nowrap">
              <span
                aria-hidden="true"
                style={{ background: SERIES_FILL[item.color] }}
                className="h-0.5 w-3 rounded-full"
              />
              <span className="font-semibold tabular-nums text-ink">{formatValue(item.values[active] ?? 0, format)}</span>
              <span className="text-muted">{item.label}</span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
