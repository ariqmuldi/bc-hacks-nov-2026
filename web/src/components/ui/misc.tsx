import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "animate-shimmer rounded-xl bg-[linear-gradient(90deg,var(--color-wash)_25%,#f7f6f1_50%,var(--color-wash)_75%)] bg-[length:200%_100%]",
        className,
      )}
      aria-hidden
      {...props}
    />
  );
}

type ProgressProps = { value: number; className?: string; tone?: "ink" | "lime" };

export function Progress({ value, className, tone = "ink" }: ProgressProps) {
  const width = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-wash", className)}
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="h-full w-full" aria-hidden>
        <rect
          width={width}
          height="4"
          className={cn("transition-[width] duration-500", tone === "lime" ? "fill-lime-deep" : "fill-ink")}
        />
      </svg>
    </div>
  );
}

type EmptyStateProps = {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center",
        className,
      )}
    >
      {icon ? <div className="text-muted">{icon}</div> : null}
      <p className="text-base font-medium text-ink">{title}</p>
      {children ? <div className="max-w-md text-sm leading-relaxed text-muted">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

type PageHeaderProps = {
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ eyebrow, title, children, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-[2.75rem]">
          {title}
        </h1>
        {children ? <div className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{children}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

type StatProps = { label: string; value: ReactNode; hint?: ReactNode; className?: string };

export function Stat({ label, value, hint, className }: StatProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="font-mono text-2xl tabular-nums text-ink">{value}</p>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

type NoticeProps = { tone?: "info" | "warn" | "good"; children: ReactNode; className?: string };

export function Notice({ tone = "info", children, className }: NoticeProps) {
  const tones = {
    info: "border-line bg-wash text-ink-soft",
    warn: "border-coral/30 bg-coral-wash text-coral-deep",
    good: "border-lime-deep/20 bg-lime-wash text-lime-deep",
  };
  return (
    <div className={cn("rounded-xl border px-4 py-3 text-sm leading-relaxed", tones[tone], className)}>
      {children}
    </div>
  );
}
