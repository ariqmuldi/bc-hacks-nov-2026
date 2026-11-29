"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { MacBook } from "./devices";

const TABS = [
  {
    label: "Home",
    line: "What Loop brought back this month, at a glance.",
    src: "/landing/dash-home.webp",
    alt: "The Loop dashboard home: $596 of revenue Loop brought back in 30 days, 702 visits and 88 new members",
  },
  {
    label: "Promotions",
    line: "Win-backs, birthdays and one more for free. On autopilot.",
    src: "/landing/dash-promotions.webp",
    alt: "The promotions page: automatic win-back, one-more-for-free and birthday messages, each with an on and off switch",
  },
  {
    label: "Customers",
    line: "Every regular, newcomer and lapsed visitor.",
    src: "/landing/dash-customers.webp",
    alt: "The customers page: each member's status, stamps, visits and spend",
  },
  {
    label: "Analytics",
    line: "Holdout groups prove every dollar.",
    src: "/landing/dash-analytics.webp",
    alt: "Promotion analytics: $596 extra revenue from 480 messages, compared against a holdout group",
  },
] as const;

export function DashboardShowcase() {
  const [active, setActive] = useState(0);

  return (
    <div className="mt-10 flex flex-col items-center">
      <div role="tablist" aria-label="Dashboard pages" className="inline-flex rounded-full bg-black/[0.05] p-1">
        {TABS.map((tab, index) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={index === active}
            onClick={() => setActive(index)}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors sm:px-5 sm:text-sm",
              index === active ? "bg-white text-graphite shadow-[0_1px_3px_rgb(0_0_0/0.12)]" : "text-slate-2 hover:text-graphite",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-4 h-6 text-[15px] text-slate-2">
        {TABS[active].line}
      </p>
      <MacBook
        screens={TABS.map(({ src, alt }) => ({ src, alt }))}
        active={active}
        sizes="(min-width: 1120px) 1040px, 94vw"
        className="mt-8 w-full max-w-[1040px]"
      />
    </div>
  );
}
