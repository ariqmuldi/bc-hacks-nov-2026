import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { SERIES_FILL } from "./chart-utils";
import type { SeriesColor } from "./chart-utils";

export type BarListItem = {
  label: string;
  value: number;
  /** Text shown at the bar's tip, e.g. "38%" or "1,204". */
  display: string;
  /** Extra context under the label. */
  note?: ReactNode;
  color?: SeriesColor;
};

type Props = {
  items: BarListItem[];
  /** Value that fills the track. Defaults to the largest item. */
  max?: number;
  className?: string;
};

/**
 * Ranked horizontal bars with the value printed at each tip, so nothing depends on
 * hover. One hue by default; pass `color: "muted"` on context rows to emphasize one.
 */
export function BarList({ items, max, className }: Props) {
  const top = max ?? Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className={cn("flex flex-col gap-3", className)}>
      {items.map((item) => {
        const share = Math.max(0, Math.min(1, item.value / top));
        const style = {
          width: `${Math.max(share * 100, item.value > 0 ? 1.5 : 0)}%`,
          background: SERIES_FILL[item.color ?? "series-1"],
        } as CSSProperties;
        return (
          <li key={item.label} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,11rem)_1fr]">
            <span className="truncate text-[13px] text-ink-2">{item.label}</span>
            <span className="flex items-center gap-2">
              <span className="flex h-3 flex-1 items-center">
                <span style={style} className="block h-3 rounded-r-[4px]" />
              </span>
              <span className="w-14 shrink-0 text-right text-[13px] font-medium tabular-nums text-ink">{item.display}</span>
            </span>
            {item.note ? <span className="col-span-2 text-xs text-muted">{item.note}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

type SparklineProps = { values: number[]; className?: string; ariaLabel: string };

/** Tiny trend line for stat tiles: the history is de-emphasized, the latest point is accented. */
export function Sparkline({ values, className, ariaLabel }: SparklineProps) {
  const width = 96;
  const height = 28;
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const x = (index: number) => 2 + ((width - 6) * index) / (values.length - 1);
  const y = (value: number) => 3 + (height - 6) * (1 - (value - min) / span);
  const points = values.map((value, index) => `${x(index)},${y(value)}`).join("L");
  const last = values.length - 1;
  return (
    <svg role="img" aria-label={ariaLabel} viewBox={`0 0 ${width} ${height}`} className={cn("h-7 w-24", className)}>
      <path d={`M${points}`} fill="none" stroke="var(--color-series-muted)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last])} r={3} fill="var(--color-series-1)" stroke="var(--color-surface)" strokeWidth={1.5} />
    </svg>
  );
}

export type Segment = { label: string; value: number; color: SeriesColor };

/** Thin bar showing how one whole splits into parts, with the figures listed beside it. */
export function SegmentedBar({ segments, className }: { segments: Segment[]; className?: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const visible = segments.filter((segment) => segment.value > 0);
  return (
    <div className={className}>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {total === 0 ? <span className="h-2 flex-1 rounded-full bg-sunken" /> : null}
        {visible.map((segment) => (
          <span
            key={segment.label}
            style={{ flexGrow: segment.value, background: SERIES_FILL[segment.color] }}
            className="h-2 min-w-1 basis-0"
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-col gap-1.5">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2 text-[13px]">
            <span aria-hidden="true" style={{ background: SERIES_FILL[segment.color] }} className="size-2.5 rounded-[3px]" />
            <span className="flex-1 text-ink-2">{segment.label}</span>
            <span className="font-medium tabular-nums text-ink">{segment.value.toLocaleString("en-CA")}</span>
            <span className="w-11 text-right tabular-nums text-muted">
              {total > 0 ? `${Math.round((segment.value / total) * 100)}%` : "–"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
