import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";

type Props = {
  label: string;
  value: string;
  /** Change vs. the comparison period as a ratio (0.12 = +12%). null hides the delta. */
  delta?: number | null;
  /** Names the comparison, e.g. "vs last month". */
  deltaLabel?: string;
  /** False when a rise is bad news (card removals, reward cost). */
  upIsGood?: boolean;
  hint?: ReactNode;
  trend?: ReactNode;
  /** Draws attention to the headline number of the view. */
  emphasis?: boolean;
  className?: string;
};

/** A headline number with its change against a named period. */
export function StatTile({ label, value, delta, deltaLabel, upIsGood = true, hint, trend, emphasis, className }: Props) {
  const hasDelta = delta !== null && delta !== undefined && Number.isFinite(delta);
  const direction = !hasDelta || Math.abs(delta) < 0.005 ? "flat" : delta > 0 ? "up" : "down";
  const good = direction === "flat" ? null : (direction === "up") === upIsGood;
  const DeltaIcon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : Minus;
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-2xl border p-5 shadow-card",
        emphasis ? "border-ink bg-ink text-white app:bg-surface app:text-ink" : "border-line bg-surface",
        "app:border-white/80 app:bg-surface/75",
        className,
      )}
    >
      <p className={cn("text-[13px]", emphasis ? "text-white/70" : "text-muted", "app:font-semibold app:text-brand-ink")}>{label}</p>
      <div className="flex items-end justify-between gap-3">
        <p className={cn("text-[28px] leading-9 font-semibold tracking-tight", emphasis && "app:text-[36px] app:font-bold")}>{value}</p>
        {trend}
      </div>
      {hasDelta ? (
        // Baseline-aligned and wrapping: the % sits on the label's first line, and a long
        // comparison drops below it instead of wrapping beside it.
        <p className="flex flex-wrap items-baseline gap-x-1 text-[13px]">
          <span
            className={cn(
              "inline-flex items-baseline gap-0.5 font-medium whitespace-nowrap",
              emphasis
                ? cn("text-white", good === null ? "app:text-muted" : good ? "app:text-good" : "app:text-bad")
                : good === null
                  ? "text-muted"
                  : good
                    ? "text-good"
                    : "text-bad",
            )}
          >
            <DeltaIcon className="size-3.5 self-center" aria-hidden="true" />
            {direction === "flat" ? "No change" : `${delta > 0 ? "+" : ""}${formatPercent(delta, 0)}`}
          </span>
          {deltaLabel ? <span className={emphasis ? "text-white/60 app:text-muted" : "text-muted"}>{deltaLabel}</span> : null}
        </p>
      ) : hint ? (
        <p className={cn("text-[13px]", emphasis ? "text-white/60 app:text-muted" : "text-muted")}>{hint}</p>
      ) : null}
      {hasDelta && hint ? <p className={cn("text-[13px]", emphasis ? "text-white/60 app:text-muted" : "text-muted")}>{hint}</p> : null}
    </div>
  );
}
