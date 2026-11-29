"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  href: string;
  icon: ReactNode;
  children: ReactNode;
  /** Match the path exactly instead of by prefix (the dashboard home). */
  exact?: boolean;
};

export function NavLink({ href, icon, children, exact }: Props) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
        "app:rounded-full app:px-3 app:pointer-coarse:h-11",
        active
          ? "bg-ink font-medium text-white app:bg-ink/7 app:font-semibold app:text-brand-ink"
          : "text-ink-2 hover:bg-sunken app:hover:bg-ink/5",
      )}
    >
      {icon}
      <span className="whitespace-nowrap">{children}</span>
    </Link>
  );
}
