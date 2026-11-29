// Small-sample statistics for campaign results (AUTO-18, AUTO-28). Pure functions.

export type Confidence = "none" | "low" | "medium" | "high";

export type Lift = {
  /** Conversion rate of people who got the message. */
  treatedRate: number;
  /** Conversion rate of the holdout group, or null when there is no holdout. */
  holdoutRate: number | null;
  /** treatedRate - holdoutRate, in rate points (0.12 = 12 points). */
  liftPoints: number | null;
  /** Visits that would not have happened without the message. May be negative. */
  incrementalVisits: number | null;
  confidence: Confidence;
};

const MIN_TREATED = 20;
const MIN_HOLDOUT = 5;

/** z statistic of a two-proportion test; 0 when it can't be computed. */
export function twoProportionZ(successA: number, totalA: number, successB: number, totalB: number): number {
  if (totalA <= 0 || totalB <= 0) return 0;
  const pooled = (successA + successB) / (totalA + totalB);
  const spread = Math.sqrt(pooled * (1 - pooled) * (1 / totalA + 1 / totalB));
  if (spread === 0) return 0;
  return (successA / totalA - successB / totalB) / spread;
}

function confidenceFromZ(z: number): Confidence {
  const size = Math.abs(z);
  if (size >= 1.96) return "high";
  if (size >= 1.28) return "medium";
  return "low";
}

/**
 * Compares people who got a message with the holdout group that got nothing.
 * The difference in visit rates, scaled to the treated group, is what the
 * dashboard calls "revenue Loop brought you" once multiplied by order value.
 */
export function measureLift(treated: number, treatedConverted: number, holdout: number, holdoutConverted: number): Lift {
  const treatedRate = treated > 0 ? treatedConverted / treated : 0;
  if (holdout <= 0) {
    return { treatedRate, holdoutRate: null, liftPoints: null, incrementalVisits: null, confidence: "none" };
  }
  const holdoutRate = holdoutConverted / holdout;
  const liftPoints = treatedRate - holdoutRate;
  const enough = treated >= MIN_TREATED && holdout >= MIN_HOLDOUT;
  return {
    treatedRate,
    holdoutRate,
    liftPoints,
    incrementalVisits: liftPoints * treated,
    confidence: enough ? confidenceFromZ(twoProportionZ(treatedConverted, treated, holdoutConverted, holdout)) : "none",
  };
}

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  none: "Not enough data yet",
  low: "Early signal",
  medium: "Likely real",
  high: "Strong evidence",
};

export const CONFIDENCE_HELP: Record<Confidence, string> = {
  none: "Needs at least 20 recipients and 5 people in the holdout group before the comparison means anything.",
  low: "The difference could easily be chance. Keep the campaign running to learn more.",
  medium: "About 4 in 5 odds the difference is real.",
  high: "At least 19 in 20 odds the difference is real.",
};

export type VariantResult = { id: string; sent: number; converted: number };

/** The leading A/B variant and how sure we are that it beats the runner-up. */
export function pickWinner(variants: VariantResult[]): { winnerId: string; confidence: Confidence } | null {
  const ranked = variants
    .filter((variant) => variant.sent > 0)
    .sort((a, b) => b.converted / b.sent - a.converted / a.sent);
  if (ranked.length < 2) return null;
  const [first, second] = ranked;
  const enough = first.sent >= MIN_TREATED && second.sent >= MIN_TREATED;
  return {
    winnerId: first.id,
    confidence: enough
      ? confidenceFromZ(twoProportionZ(first.converted, first.sent, second.converted, second.sent))
      : "none",
  };
}

/** Relative change between two periods; null when the earlier value is zero. */
export function relativeChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return (current - previous) / previous;
}
