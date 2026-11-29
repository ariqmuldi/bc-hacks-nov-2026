import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Checkboxes and radios drawn as pills and cards. The real input stays in the
// DOM (visually hidden), so they work with the keyboard and without JavaScript.

type PillProps = {
  type: "checkbox" | "radio";
  name: string;
  value: string;
  defaultChecked: boolean;
  children: ReactNode;
};

export function ChoicePill({ type, name, value, defaultChecked, children }: PillProps) {
  return (
    <label
      className={cn(
        "inline-flex h-9 cursor-pointer items-center rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink-soft transition-colors select-none",
        "hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
      )}
    >
      <input type={type} name={name} value={value} defaultChecked={defaultChecked} className="sr-only" />
      {children}
    </label>
  );
}

type CardProps = {
  name: string;
  value: string;
  defaultChecked: boolean;
  title: string;
  tag?: string;
  children: ReactNode;
};

export function ChoiceCard({ name, value, defaultChecked, title, tag, children }: CardProps) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-xl border border-line-strong bg-surface p-3.5 transition-colors",
        "hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-wash",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="mt-1 size-4 shrink-0 accent-ink"
      />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
          {title}
          {tag ? (
            <span className="rounded-full bg-wash px-2 py-0.5 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
              {tag}
            </span>
          ) : null}
        </span>
        <span className="mt-1 block text-[13px] leading-relaxed text-muted">{children}</span>
      </span>
    </label>
  );
}
