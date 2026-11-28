// Plain-language descriptions of log events, shared by the dashboard feed, the
// activity log, staff mode and the customer's own card history.
import type { EventMeta } from "@/lib/db/json-types";
import { formatMoney } from "@/lib/format";

export type EventKind =
  | "join"
  | "stamp"
  | "reward_earned"
  | "redeem"
  | "adjust"
  | "reward_granted"
  | "reward_voided"
  | "offer_applied"
  | "card_removed"
  | "card_restored"
  | "opt_out"
  | "opt_in";

export type EventTone = "good" | "brand" | "info" | "warn" | "bad" | "neutral";

export type EventText = { title: string; detail: string | null; tone: EventTone };

type Input = {
  type: EventKind;
  stampsDelta: number;
  amountCents: number | null;
  source: string;
  reason: string | null;
  meta: EventMeta | null;
};

const stamps = (count: number) => `${Math.abs(count)} stamp${Math.abs(count) === 1 ? "" : "s"}`;

const SOURCE_LABELS: Record<string, string> = {
  tap: "Tap",
  qr: "QR poster",
  staff: "Staff mode",
  dashboard: "Dashboard",
  app: "Loop app",
  system: "Automatic",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

export function describeEvent(event: Input): EventText {
  const amount = event.amountCents !== null ? formatMoney(event.amountCents) : null;
  switch (event.type) {
    case "join":
      return {
        title: "Joined",
        detail: `${sourceLabel(event.source)}${event.stampsDelta > 0 ? `, welcome ${stamps(event.stampsDelta)}` : ""}`,
        tone: "brand",
      };
    case "stamp": {
      const parts: string[] = [];
      if (event.meta?.offerTitle && (event.meta.bonusStamps ?? 0) > 0) parts.push(event.meta.offerTitle);
      if (amount) parts.push(amount);
      if (event.source === "staff") parts.push("Staff mode");
      return { title: `+${stamps(event.stampsDelta)}`, detail: parts.join(" · ") || null, tone: "info" };
    }
    case "reward_earned":
      return { title: "Earned a reward", detail: event.meta?.rewardTitle ?? null, tone: "good" };
    case "redeem":
      return { title: "Redeemed a reward", detail: event.meta?.rewardTitle ?? null, tone: "good" };
    case "adjust":
      return {
        title: `${event.stampsDelta >= 0 ? "Added" : "Removed"} ${stamps(event.stampsDelta)} by hand`,
        detail: event.reason,
        tone: "warn",
      };
    case "reward_granted":
      return { title: "Reward granted by hand", detail: event.reason, tone: "warn" };
    case "reward_voided":
      return { title: "Reward voided", detail: event.reason, tone: "bad" };
    case "offer_applied":
      return { title: "Offer used", detail: event.meta?.offerTitle ?? null, tone: "brand" };
    case "card_removed":
      return { title: "Removed their card", detail: null, tone: "bad" };
    case "card_restored":
      return { title: "Added their card back", detail: null, tone: "good" };
    case "opt_out":
      return { title: "Turned off promotions", detail: null, tone: "neutral" };
    case "opt_in":
      return { title: "Turned promotions back on", detail: null, tone: "neutral" };
  }
}

export const EVENT_FILTERS: Array<{ key: string; label: string; types: EventKind[] }> = [
  { key: "all", label: "Everything", types: [] },
  { key: "visits", label: "Stamps", types: ["stamp"] },
  { key: "joins", label: "Joins", types: ["join"] },
  { key: "rewards", label: "Rewards", types: ["reward_earned", "redeem", "reward_granted", "reward_voided"] },
  { key: "manual", label: "Manual changes", types: ["adjust", "reward_granted", "reward_voided"] },
  { key: "offers", label: "Offers", types: ["offer_applied"] },
  { key: "removals", label: "Removals", types: ["card_removed", "card_restored", "opt_out", "opt_in"] },
];
