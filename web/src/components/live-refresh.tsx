"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

type Props = {
  /** Only poll while something is actually in progress. */
  active: boolean;
  intervalMs?: number;
};

/**
 * Re-renders the current page's server components on an interval, so progress
 * from background jobs shows up without a manual reload. Renders nothing.
 */
export function LiveRefresh({ active, intervalMs = 1500 }: Props) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs, router]);
  return null;
}
