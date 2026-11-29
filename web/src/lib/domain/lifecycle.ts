// Customer segments (DASH-05). The SQL in services/customers.ts mirrors these rules;
// keep the two in sync.
import type { Segment } from "@/lib/db/json-types";
import { daysBetween } from "@/lib/time";

export const NEW_DAYS = 14;
export const LAPSED_DAYS = 30;
export const AT_RISK_MIN_DAYS = 14;
export const REGULAR_VISITS_30D = 2;
export const CLOSE_TO_REWARD_STAMPS = 2;
export const VIP_MIN_VISITS_90D = 5;
export const VIP_TOP_SHARE = 0.1;

export type Lifecycle = "new" | "active" | "regular" | "vip" | "at_risk" | "lapsed";

export type CardStats = {
  joinedAt: Date;
  lastVisitAt: Date | null;
  visits30d: number;
  avgGapDays: number | null;
  stamps: number;
  stampsRequired: number;
  rewardsAvailable: number;
  isVip: boolean;
  removedAt: Date | null;
};

/** Days without a visit after which a customer counts as at risk: twice their usual gap, at least 14. */
export function atRiskAfterDays(avgGapDays: number | null): number {
  const twiceUsual = avgGapDays === null ? 0 : avgGapDays * 2;
  return Math.max(AT_RISK_MIN_DAYS, twiceUsual);
}

export type Classification = {
  primary: Lifecycle;
  segments: Segment[];
  daysSinceLastVisit: number | null;
  daysInactive: number;
};

export function classify(stats: CardStats, now: Date): Classification {
  const reference = stats.lastVisitAt ?? stats.joinedAt;
  const daysInactive = Math.max(0, daysBetween(reference, now));
  const isLapsed = daysInactive >= LAPSED_DAYS;
  const isAtRisk = !isLapsed && daysInactive >= atRiskAfterDays(stats.avgGapDays);
  const isNew = daysBetween(stats.joinedAt, now) < NEW_DAYS;
  const isRegular = stats.visits30d >= REGULAR_VISITS_30D;
  const remaining = stats.stampsRequired - stats.stamps;

  const segments: Segment[] = [];
  if (isNew) segments.push("new");
  if (isRegular) segments.push("regular");
  if (stats.isVip) segments.push("vip");
  if (isAtRisk) segments.push("at_risk");
  if (isLapsed) segments.push("lapsed");
  if (remaining > 0 && remaining <= CLOSE_TO_REWARD_STAMPS) segments.push("close_to_reward");
  if (stats.rewardsAvailable > 0) segments.push("reward_waiting");
  if (stats.removedAt) segments.push("removed");

  let primary: Lifecycle = "active";
  if (isLapsed) primary = "lapsed";
  else if (isAtRisk) primary = "at_risk";
  else if (stats.isVip) primary = "vip";
  else if (isRegular) primary = "regular";
  else if (isNew) primary = "new";

  return {
    primary,
    segments,
    daysSinceLastVisit: stats.lastVisitAt ? Math.max(0, daysBetween(stats.lastVisitAt, now)) : null,
    daysInactive,
  };
}

export const SEGMENT_LABELS: Record<Segment, string> = {
  all: "All members",
  new: "New",
  regular: "Regular",
  vip: "VIP",
  at_risk: "At risk",
  lapsed: "Lapsed",
  close_to_reward: "Close to reward",
  reward_waiting: "Reward waiting",
  removed: "Card removed",
};

export const SEGMENT_DESCRIPTIONS: Record<Segment, string> = {
  all: "Everyone with a card",
  new: "Joined in the last 14 days",
  regular: "2 or more visits in the last 30 days",
  vip: "Top 10% by visits over the last 90 days",
  at_risk: "No visit in twice their usual gap, and at least 14 days",
  lapsed: "No visit in 30 days or more",
  close_to_reward: "1–2 stamps away from a reward",
  reward_waiting: "Has a reward they haven't used yet",
  removed: "Deleted the card from their wallet",
};

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  new: "New",
  active: "Member",
  regular: "Regular",
  vip: "VIP",
  at_risk: "At risk",
  lapsed: "Lapsed",
};
