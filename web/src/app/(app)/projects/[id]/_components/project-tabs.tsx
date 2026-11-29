"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type Props = { id: string; faceless: boolean; counts: { variants: number } };

export function ProjectTabs({ id, faceless, counts }: Props) {
  const pathname = usePathname();
  const base = `/projects/${id}`;
  const tabs = [
    ...(faceless
      ? []
      : [
          { href: base, label: "Script" },
          { href: `${base}/shots`, label: "Shot list" },
          { href: `${base}/footage`, label: "Footage" },
        ]),
    { href: `${base}/variants`, label: counts.variants ? `Variants (${counts.variants})` : "Variants" },
    { href: `${base}/test`, label: "Test" },
  ];
  return (
    <nav aria-label="Project" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-1 rounded-full border border-line bg-surface p-1">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                  active ? "bg-ink text-paper" : "text-ink-soft hover:bg-wash hover:text-ink",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
