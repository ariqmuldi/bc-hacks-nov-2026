import type { MetricTotals, PrimaryMetric } from "@/types/domain";

// How variants in a test are scored and when a winner is called. Pure functions.

export type Scored = { id: string; metrics: MetricTotals };

/**
 * The default score, 0 to 100: views and shares push it up, skip rate pulls
 * it down. Each part is measured against the best variant in the same test.
 */
export function compositeScores(rows: Scored[]): Map<string, number> {
  const maxViews = Math.max(1, ...rows.map((row) => row.metrics.views));
  const maxShares = Math.max(1, ...rows.map((row) => row.metrics.shares));
  const maxHold = Math.max(0.01, ...rows.map((row) => 1 - row.metrics.skipRate));
  const scores = new Map<string, number>();
  for (const row of rows) {
    const value =
      0.55 * (row.metrics.views / maxViews) +
      0.3 * (row.metrics.shares / maxShares) +
      0.15 * ((1 - row.metrics.skipRate) / maxHold);
    scores.set(row.id, Number((value * 100).toFixed(1)));
  }
  return scores;
}

export function metricValue(metric: PrimaryMetric, metrics: MetricTotals, score: number): number {
  if (metric === "views") return metrics.views;
  if (metric === "shares") return metrics.shares;
  if (metric === "saves") return metrics.saves;
  return score;
}

export const METRIC_LABELS: Record<PrimaryMetric, string> = {
  score: "Score",
  views: "Views",
  shares: "Shares",
  saves: "Saves",
};

export type Ranked = { id: string; value: number; score: number; metrics: MetricTotals };

/** Variants ordered best first on the chosen metric. Ties go to the higher score, then to more views. */
export function rank(rows: Scored[], metric: PrimaryMetric): Ranked[] {
  const scores = compositeScores(rows);
  return rows
    .map((row) => {
      const score = scores.get(row.id) ?? 0;
      return { id: row.id, score, value: metricValue(metric, row.metrics, score), metrics: row.metrics };
    })
    .sort((a, b) => b.value - a.value || b.score - a.score || b.metrics.views - a.metrics.views);
}

export type Decision = { winnerId: string; reason: string; lead: number };

/**
 * Calls the winner at 24 hours, or earlier when one variant is far enough
 * ahead on enough views. Returns null while it is still too close to call.
 */
export function decide(
  rows: Scored[],
  metric: PrimaryMetric,
  hours: number,
  medianViews: number,
): Decision | null {
  const ranked = rank(rows, metric);
  const leader = ranked[0];
  if (!leader) return null;
  const second = ranked[1];
  const lead = second && second.value > 0 ? leader.value / second.value : Number.POSITIVE_INFINITY;
  const name = METRIC_LABELS[metric].toLowerCase();
  const ahead = Number.isFinite(lead) ? `${Math.round((lead - 1) * 100)}% ahead of second place` : "the only one with results";

  if (hours >= 24) {
    return { winnerId: leader.id, lead, reason: `Led on ${name} at the 24 hour check-in, ${ahead}.` };
  }
  const enoughViews = leader.metrics.views >= Math.max(250, medianViews * 0.06);
  // The composite score is squeezed into 0 to 100, so a wide margin is smaller on it than on raw counts.
  const wide = metric === "score" ? lead >= 1.3 : lead >= 1.6;
  if (hours >= 6 && wide && enoughViews) {
    return { winnerId: leader.id, lead, reason: `Called early at ${hours} hours: ${ahead} on ${name}.` };
  }
  return null;
}
