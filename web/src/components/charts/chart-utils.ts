import { formatCompact, formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";

export type ValueFormat = "number" | "money" | "percent";
export type SeriesColor = "series-1" | "series-2" | "series-3" | "muted";

export const SERIES_FILL: Record<SeriesColor, string> = {
  "series-1": "var(--color-series-1)",
  "series-2": "var(--color-series-2)",
  "series-3": "var(--color-series-3)",
  muted: "var(--color-series-muted)",
};

/** One-hue ramp for magnitude (heatmaps), light to dark. */
export const SEQUENTIAL_BLUE = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"] as const;

/** Full value for tooltips, labels and tables. */
export function formatValue(value: number, format: ValueFormat): string {
  if (format === "money") return formatMoney(value);
  if (format === "percent") return formatPercent(value);
  return formatNumber(value);
}

/** Compact value for axis ticks. */
export function formatTick(value: number, format: ValueFormat, compact: boolean): string {
  if (format === "money") return compact ? formatMoneyCompact(value) : formatMoney(value);
  if (format === "percent") return formatPercent(value, 0);
  return compact ? formatCompact(value) : formatNumber(value);
}

/** A round axis maximum at or above `max`, and the tick step that divides it evenly. */
export function niceScale(max: number, targetTicks = 4): { max: number; step: number } {
  if (!Number.isFinite(max) || max <= 0) return { max: 1, step: 1 };
  const rough = max / targetTicks;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  return { max: Math.ceil(max / step) * step, step };
}
