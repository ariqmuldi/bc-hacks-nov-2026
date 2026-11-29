import Link from "next/link";
import { cn } from "@/lib/cn";

export type TabItem = { key: string; label: string; href: string; count?: number | null };

type Props = { items: TabItem[]; active: string; label: string; className?: string };

/** Link-based tabs: the selected tab lives in the URL, so views can be shared and reloaded. */
export function LinkTabs({ items, active, label, className }: Props) {
  return (
    <nav aria-label={label} className={cn(
        "flex min-w-0 flex-wrap gap-1 rounded-xl bg-sunken p-1",
        // Chips, as in the app. On narrow screens they scroll sideways.
        "app:gap-2 app:bg-transparent app:p-0 app:max-md:max-w-full app:max-md:flex-nowrap app:max-md:overflow-x-auto app:max-md:p-1",
        className,
      )}>
      {items.map((item) => {
        const selected = item.key === active;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] whitespace-nowrap transition-colors",
              "app:h-9 app:rounded-full app:px-4 app:pointer-coarse:h-11",
              selected
                ? "bg-surface font-medium text-ink shadow-card app:bg-brand-ink app:text-white app:shadow-none"
                : "text-muted hover:text-ink app:bg-sunken app:text-ink-2 app:hover:bg-line-strong",
            )}
          >
            {item.label}
            {item.count !== null && item.count !== undefined ? (
              <span className={cn("tabular-nums", selected ? "text-muted app:text-white/70" : "text-faint app:text-muted")}>{item.count}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
