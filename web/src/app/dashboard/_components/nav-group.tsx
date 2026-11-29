"use client";

import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = { label: string; icon: ReactNode; paths: string[]; children: ReactNode };

/** A collapsible set of nav links. Starts open when one of its pages is showing. */
export function NavGroup({ label, icon, paths, children }: Props) {
  const pathname = usePathname();
  const inside = paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? inside;
  const id = useId();
  return (
    <div className="contents lg:flex lg:flex-col lg:gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setToggled(!open)}
        className="flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-sm text-ink-2 hover:bg-sunken app:rounded-full app:px-3 app:pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0"
      >
        {icon}
        <span className="whitespace-nowrap">{label}</span>
        <ChevronDown className={cn("ml-auto transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      <div id={id} className={open ? "contents lg:flex lg:flex-col lg:gap-1 lg:pl-3" : "hidden"}>
        {children}
      </div>
    </div>
  );
}
