import { ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const CONTROL =
  "w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-faint " +
  "transition-colors hover:border-faint focus:border-series-1 focus:outline-none focus:ring-2 focus:ring-series-1/20 " +
  "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted " +
  "app:focus:border-brand app:focus:ring-brand/20";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(CONTROL, "h-10 app:pointer-coarse:h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(CONTROL, "min-h-24 py-2.5 leading-relaxed", className)} {...props} />;
}

/** Our own chevron instead of the browser's, which Safari draws flush against the right edge. */
export function Select({
  className,
  wrapperClassName,
  children,
  ...props
}: ComponentProps<"select"> & { /** Sizes the box around the select, e.g. a fixed width in a row. */ wrapperClassName?: string }) {
  return (
    <span className={cn("relative block w-full", wrapperClassName)}>
      <select className={cn(CONTROL, "h-10 cursor-pointer appearance-none pr-9 app:pointer-coarse:h-11", className)} {...props}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
    </span>
  );
}

type FieldProps = {
  label: string;
  /** The id of the control inside; ties the label and messages to it. */
  htmlFor: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
};

/** A labeled form control with an optional hint and error message. */
export function Field({ label, htmlFor, hint, error, children, className }: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink-2">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-[13px] text-bad">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

type CheckboxProps = Omit<ComponentProps<"input">, "type"> & { label: ReactNode; description?: ReactNode };

export function Checkbox({ label, description, className, id, ...props }: CheckboxProps) {
  return (
    <label htmlFor={id} className={cn("flex cursor-pointer items-start gap-3", className)}>
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 rounded border-line-strong accent-ink app:accent-brand"
        {...props}
      />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm text-ink">{label}</span>
        {description ? <span className="text-[13px] text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

/** Banner for the result of a form action. */
export function FormMessage({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const styles = {
    error: "border-bad/25 bg-bad-soft text-bad",
    success: "border-good/25 bg-good-soft text-good",
    info: "border-info/25 bg-info-soft text-info",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("rounded-xl border px-3 py-2 text-[13px]", styles)}>
      {children}
    </p>
  );
}
