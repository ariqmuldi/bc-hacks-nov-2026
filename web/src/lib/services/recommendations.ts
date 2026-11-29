import "server-only";
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { campaigns } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { rewardInSentence } from "@/lib/domain/message-text";
import { CONFIDENCE_LABELS } from "@/lib/domain/stats";
import { formatMoney, formatPercent } from "@/lib/format";
import { DAY_MS, WEEKDAY_NAMES, formatClock } from "@/lib/time";
import { campaignStats, hourlyHeatmap, rewardStats } from "./analytics";
import { segmentCounts } from "./customers";

export type Recommendation = {
  id: string;
  /** What is going on, with the number that matters. */
  title: string;
  /** Why it matters and what the suggested action does. */
  body: string;
  action: { label: string; href: string };
  /** Rough size of the opportunity, shown as a small tag. */
  impact: string | null;
  kind: "campaign" | "insight" | "setup";
};

const MONDAY_FIRST = [...WEEKDAY_NAMES.slice(1), WEEKDAY_NAMES[0]];

/**
 * Rule-based suggestions from the business's own numbers (DASH-03, AI-02). These are
 * plain arithmetic, so they work without any AI key; the assistant page can add
 * AI-written wording on top when one is configured.
 */
export async function recommendations(
  db: DbOrTx,
  business: Business,
  program: Program,
  now: Date,
): Promise<Recommendation[]> {
  const [counts, heat, rewards, stats, active] = [
    await segmentCounts(db, business, program, now),
    await hourlyHeatmap(db, business, 28, now),
    await rewardStats(db, business, now),
    await campaignStats(db, business, program, { since: new Date(now.getTime() - 90 * DAY_MS) }),
    await db
      .select({ templateKey: campaigns.templateKey })
      .from(campaigns)
      .where(and(eq(campaigns.businessId, business.id), eq(campaigns.status, "active"))),
  ];
  const isOn = (key: string) => active.some((campaign) => campaign.templateKey === key);
  const reward = rewardInSentence(program.rewardTitle);
  const visitValue = business.avgOrderValueCents;
  const list: Recommendation[] = [];

  if (business.status !== "live") {
    list.push({
      id: "go-live",
      title: "Your program isn't live yet",
      body: "Customers can't join until you go live. Check your card design and program, then switch it on.",
      action: { label: "Finish setup", href: "/onboarding" },
      impact: null,
      kind: "setup",
    });
  }

  if (counts.at_risk >= 3 && !isOn("win_back")) {
    list.push({
      id: "win-back",
      title: `${counts.at_risk} regulars have gone quiet`,
      body: "They haven't visited in twice their usual gap. Win-back sends each of them a double-stamps offer once, with a holdout group so you can see whether it worked.",
      action: { label: "Turn on Win-back", href: "/dashboard/promotions?enable=win_back" },
      impact: `Up to ${formatMoney(Math.round(counts.at_risk * 0.2) * visitValue)} in visits`,
      kind: "campaign",
    });
  }

  if (counts.close_to_reward >= 3 && !isOn("one_more")) {
    list.push({
      id: "one-more",
      title: `${counts.close_to_reward} customers are 1–2 stamps from a ${reward}`,
      body: "A short nudge to people this close usually brings them in sooner. It only goes to those who haven't been back in two days.",
      action: { label: "Turn on One more for free", href: "/dashboard/promotions?enable=one_more" },
      impact: null,
      kind: "campaign",
    });
  }

  if (counts.lapsed >= 5 && !isOn("lapsed")) {
    list.push({
      id: "lapsed",
      title: `${counts.lapsed} members haven't visited in 30 days`,
      body: "The Lapsed automation sends a stronger one-time offer when someone crosses 30 days, and never messages people who lapsed long ago.",
      action: { label: "Review the Lapsed automation", href: "/dashboard/promotions?enable=lapsed" },
      impact: null,
      kind: "campaign",
    });
  }

  if (heat.slowest && heat.busiest && heat.busiest.visits > 0 && !isOn("slow_hours")) {
    const hour = `${String(heat.slowest.hour).padStart(2, "0")}:00`;
    list.push({
      id: "slow-hours",
      title: `${MONDAY_FIRST[heat.slowest.weekday]} at ${formatClock(hour)} is your quietest hour`,
      body: `Only ${heat.slowest.visits} member visits there in the last 4 weeks, against ${heat.busiest.visits} in your busiest hour. A same-day double-stamps window for regulars can fill it.`,
      action: { label: "Set up a slow-hours boost", href: "/dashboard/promotions?enable=slow_hours" },
      impact: null,
      kind: "insight",
    });
  }

  if (rewards.expiringSoon >= 2 && !isOn("reward_expiring")) {
    list.push({
      id: "expiring",
      title: `${rewards.expiringSoon} rewards expire in the next two weeks`,
      body: "A reminder brings people in to use them, and they rarely leave with only the free item.",
      action: { label: "Turn on expiry reminders", href: "/dashboard/promotions?enable=reward_expiring" },
      impact: null,
      kind: "campaign",
    });
  }

  if (counts.reward_waiting >= 5) {
    list.push({
      id: "reward-waiting",
      title: `${counts.reward_waiting} members have a ${reward} waiting`,
      body: "Send a one-off reminder to just this group. It counts toward each customer's weekly message limit like any promotion.",
      action: {
        label: "Draft a reminder",
        href: `/dashboard/promotions?add=1&segment=reward_waiting&body=${encodeURIComponent(`Your ${reward} is still waiting. Come grab it this week.`)}`,
      },
      impact: null,
      kind: "campaign",
    });
  }

  for (const entry of stats) {
    if (entry.winner && (entry.winner.confidence === "medium" || entry.winner.confidence === "high") && entry.campaign.status === "active") {
      const winner = entry.variants.find((variant) => variant.id === entry.winner?.winnerId);
      const other = entry.variants.find((variant) => variant.id !== entry.winner?.winnerId);
      if (winner && other && winner.rate > other.rate) {
        list.push({
          id: `ab-${entry.campaign.id}`,
          title: `Version ${winner.id.toUpperCase()} of ${entry.campaign.name} is ahead`,
          body: `${formatPercent(winner.rate, 0)} of recipients came back, against ${formatPercent(other.rate, 0)} for the other wording. ${CONFIDENCE_LABELS[entry.winner.confidence]}.`,
          action: { label: "See the test", href: `/dashboard/promotions/${entry.campaign.id}` },
          impact: null,
          kind: "insight",
        });
      }
    }
  }

  return list.slice(0, 5);
}
