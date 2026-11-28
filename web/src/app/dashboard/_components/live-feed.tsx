"use client";

import { Gift, PartyPopper, Pencil, Stamp, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { EventKind, EventTone } from "@/lib/domain/event-text";
import { formatRelative } from "@/lib/time";
import { getFeed } from "../actions";
import type { FeedItem } from "../actions";

const ICONS: Partial<Record<EventKind, ReactNode>> = {
  join: <UserPlus aria-hidden="true" />,
  stamp: <Stamp aria-hidden="true" />,
  reward_earned: <PartyPopper aria-hidden="true" />,
  redeem: <Gift aria-hidden="true" />,
  card_removed: <UserMinus aria-hidden="true" />,
  adjust: <Pencil aria-hidden="true" />,
};

const TONES: Record<EventTone, string> = {
  good: "bg-good-soft text-good",
  brand: "bg-brand-soft text-brand-ink",
  info: "bg-info-soft text-info",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  neutral: "bg-sunken text-muted",
};

const POLL_MS = 5000;

/** Taps, joins and redemptions as they happen (DASH-02). Polls quietly; new rows slide in. */
export function LiveFeed({ initial, initialNow }: { initial: FeedItem[]; initialNow: number }) {
  const [items, setItems] = useState(initial);
  const [now, setNow] = useState(initialNow);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const next = await getFeed(12);
        if (cancelled) return;
        setItems((previous) => {
          const known = new Set(previous.map((item) => item.id));
          const added = next.filter((item) => !known.has(item.id)).map((item) => item.id);
          if (added.length > 0) setFresh(new Set(added));
          return next;
        });
        setNow(Date.now());
      } catch {
        // A failed poll is fine; the next one will catch up.
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (items.length === 0) {
    return <p className="px-5 py-10 text-center text-[13px] text-muted">Taps will show up here as they happen.</p>;
  }

  return (
    <ul aria-live="polite" className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.id} className={cn("flex items-center gap-3 px-5 py-2.5", fresh.has(item.id) && "animate-rise")}>
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4", TONES[item.tone])}>
            {ICONS[item.type] ?? <Stamp aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ink">
              <Link href={`/dashboard/customers/${item.cardId}`} className="font-medium hover:underline">
                {item.customer}
              </Link>{" "}
              <span className="text-ink-2">{item.title.toLowerCase().startsWith("+") ? `got ${item.title}` : item.title.toLowerCase()}</span>
            </p>
            {item.detail ? <p className="truncate text-xs text-muted">{item.detail}</p> : null}
          </div>
          <time dateTime={new Date(item.at).toISOString()} className="shrink-0 text-xs whitespace-nowrap text-muted">
            {formatRelative(new Date(item.at), new Date(now))}
          </time>
        </li>
      ))}
    </ul>
  );
}
