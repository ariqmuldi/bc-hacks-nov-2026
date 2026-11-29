import Link from "next/link";
import { cn } from "@/lib/cn";

export type TabItem = { key: string; label: string; href: string; count?: number | null };

type Props = { items: TabItem[]; active: string; label: string; className?: string };

/** Link-based tabs: the selected tab lives in the URL, so views can be shared and reloaded. */
export function LinkTabs({ items, active, label, className }: Props) {
  return (
    <nav aria-label={label} className={cn("flex flex-wrap gap-1 rounded-xl bg-sunken p-1", className)}>
      {items.map((item) => {
        const selected = item.key === active;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] whitespace-nowrap transition-colors",
              selected ? "bg-surface font-medium text-ink shadow-card" : "text-muted hover:text-ink",
            )}
          >
            {item.label}
            {item.count !== null && item.count !== undefined ? (
              <span className={cn("tabular-nums", selected ? "text-muted" : "text-faint")}>{item.count}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
