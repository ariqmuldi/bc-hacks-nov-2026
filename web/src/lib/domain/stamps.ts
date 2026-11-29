// Pure stamp arithmetic. No database access, so the rules are easy to test.
import type { OfferKind } from "@/lib/db/json-types";

export type StampOffer = { kind: OfferKind; value: number; title: string };

export type StampInput = {
  currentStamps: number;
  stampsRequired: number;
  stampsPerVisit: number;
  /** Number of qualifying items in this visit (group orders in staff mode). */
  quantity: number;
  offer: StampOffer | null;
  /** Base stamps this card already earned today, in the business's time zone. */
  baseStampsToday: number;
  dailyMaxStamps: number;
};

export type StampOutcome =
  | {
      ok: true;
      baseStamps: number;
      bonusStamps: number;
      earned: number;
      newStamps: number;
      rewardsEarned: number;
      /** True when the daily maximum trimmed what this visit would have earned. */
      limitedByDailyMax: boolean;
    }
  | { ok: false; reason: "daily_limit" };

/**
 * Works out what one visit earns.
 *
 * The daily maximum (SEC-02) limits base stamps only; bonus stamps from an offer
 * are added on top so a "double stamps" promotion isn't cancelled out by the cap.
 * Stamps beyond a full card carry over to the next one (PROG-05).
 */
export function computeStamps(input: StampInput): StampOutcome {
  const required = Math.max(1, input.stampsRequired);
  const allowance = Math.max(0, input.dailyMaxStamps - input.baseStampsToday);
  if (allowance <= 0) return { ok: false, reason: "daily_limit" };

  const wanted = Math.max(1, input.stampsPerVisit) * Math.max(1, Math.floor(input.quantity));
  const baseStamps = Math.min(wanted, allowance);

  let bonusStamps = 0;
  if (input.offer?.kind === "double_stamps") bonusStamps = baseStamps;
  if (input.offer?.kind === "bonus_stamps") bonusStamps = Math.max(0, input.offer.value);

  const earned = baseStamps + bonusStamps;
  const total = Math.max(0, input.currentStamps) + earned;
  return {
    ok: true,
    baseStamps,
    bonusStamps,
    earned,
    newStamps: total % required,
    rewardsEarned: Math.floor(total / required),
    limitedByDailyMax: baseStamps < wanted,
  };
}

/** Applies a manual adjustment (DASH-07). Stamps never go below zero. */
export function applyAdjustment(
  currentStamps: number,
  delta: number,
  stampsRequired: number,
): { newStamps: number; rewardsEarned: number; appliedDelta: number } {
  const required = Math.max(1, stampsRequired);
  if (delta >= 0) {
    const total = currentStamps + delta;
    return { newStamps: total % required, rewardsEarned: Math.floor(total / required), appliedDelta: delta };
  }
  const newStamps = Math.max(0, currentStamps + delta);
  return { newStamps, rewardsEarned: 0, appliedDelta: newStamps - currentStamps };
}

/** Seconds until this card may be stamped again by a tap; 0 when it can be stamped now (PROG-03). */
export function cooldownRemainingSeconds(lastVisitAt: Date | null, cooldownMinutes: number, now: Date): number {
  if (!lastVisitAt || cooldownMinutes <= 0) return 0;
  const readyAt = lastVisitAt.getTime() + cooldownMinutes * 60_000;
  return Math.max(0, Math.ceil((readyAt - now.getTime()) / 1000));
}

/** Welcome stamps never complete a card on their own. */
export function welcomeStampCount(welcomeStamps: number, stampsRequired: number): number {
  return Math.max(0, Math.min(welcomeStamps, stampsRequired - 1));
}

/** Updates the running average of days between visits with one more gap. */
export function nextAverageGap(previousAverage: number | null, visitCountBefore: number, gapDays: number): number {
  // visitCountBefore visits means (visitCountBefore - 1) gaps were averaged so far.
  const gapsSoFar = Math.max(0, visitCountBefore - 1);
  if (previousAverage === null || gapsSoFar === 0) return gapDays;
  return (previousAverage * gapsSoFar + gapDays) / (gapsSoFar + 1);
}
