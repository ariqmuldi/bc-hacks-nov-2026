"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";

type Props = {
  variant: "sidebar" | "tabs";
  /** Render without reading the URL. Used as the fallback while the path is not known yet. */
  inert?: boolean;
};

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Links({ variant, pathname }: { variant: Props["variant"]; pathname: string | null }) {
  if (variant === "tabs") {
    return (
      <ul className="flex items-stretch justify-around">
        {NAV.filter((item) => item.mobile).map((item) => {
          const active = pathname ? isActive(pathname, item.href) : false;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                  active ? "text-ink" : "text-muted",
                )}
              >
                <item.icon className="size-5" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = pathname ? isActive(pathname, item.href) : false;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition-colors",
                active ? "bg-ink text-paper" : "text-ink-soft hover:bg-wash hover:text-ink",
              )}
            >
              <item.icon className="size-[18px]" strokeWidth={1.9} aria-hidden />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActiveLinks({ variant }: { variant: Props["variant"] }) {
  return <Links variant={variant} pathname={usePathname()} />;
}

export function NavLinks({ variant, inert }: Props) {
  return inert ? <Links variant={variant} pathname={null} /> : <ActiveLinks variant={variant} />;
}
