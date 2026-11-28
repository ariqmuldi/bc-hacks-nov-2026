import "server-only";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { appMeta, businesses, cards, programs, tapKeys } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { FIRST_NAMES, LAST_INITIALS } from "@/lib/db/seed-data";
import { envFlag } from "@/lib/env";
import { DAY_MS, HOUR_MS, MINUTE_MS, isOpenNow, zonedParts } from "@/lib/time";
import { addStamps, availableRewards, joinProgram, redeemReward, registerDevice } from "./cards";

const CURSOR_KEY = "demo_sim_cursor";
const SLICE_MS = 10 * MINUTE_MS;
/** After a long pause (laptop asleep, server stopped) only the most recent stretch is filled in. */
const MAX_CATCH_UP_MS = 2 * DAY_MS;

export type DemoSimSummary = { enabled: boolean; visits: number; joins: number; redemptions: number };

function poisson(mean: number): number {
  if (mean <= 0) return 0;
  const limit = Math.exp(-mean);
  let count = 0;
  let product = Math.random();
  while (product > limit) {
    count += 1;
    product *= Math.random();
  }
  return count;
}

/** How busy this slice is relative to an average open hour: quiet weekends, a morning and lunch peak. */
function busyness(business: Business, at: Date): number {
  if (isOpenNow(business.hours, business.timezone, at) !== true) return 0;
  const local = zonedParts(at, business.timezone);
  const weekend = local.weekday === 0 || local.weekday === 6 ? 0.45 : 1;
  const peak = local.hour === 8 || local.hour === 9 || local.hour === 12 || local.hour === 13 ? 1.5 : 1;
  const lull = local.hour === 14 || local.hour === 15 ? 0.6 : 1;
  return weekend * peak * lull;
}

async function simulateBusiness(
  db: Db,
  ctx: { business: Business; program: Program },
  from: Date,
  to: Date,
  summary: DemoSimSummary,
): Promise<void> {
  const { business, program } = ctx;
  const [members] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(cards)
    .where(and(eq(cards.businessId, business.id), isNull(cards.removedAt)));
  const [tapKey] = await db
    .select({ id: tapKeys.id })
    .from(tapKeys)
    .where(and(eq(tapKeys.businessId, business.id), eq(tapKeys.active, true)))
    .orderBy(asc(tapKeys.createdAt))
    .limit(1);
  // Roughly one member in nine visits on a given day, spread over about ten open hours.
  const visitsPerOpenHour = Math.max(0.2, ((members?.count ?? 0) * 0.11) / 10);
  const joinsPerOpenHour = Math.max(0.03, (members?.count ?? 0) * 0.0012);

  for (let sliceStart = from.getTime(); sliceStart < to.getTime(); sliceStart += SLICE_MS) {
    const sliceEnd = Math.min(sliceStart + SLICE_MS, to.getTime());
    const hours = (sliceEnd - sliceStart) / HOUR_MS;
    const level = busyness(business, new Date(sliceStart));
    if (level === 0) continue;

    const visits = poisson(visitsPerOpenHour * hours * level);
    for (let i = 0; i < visits; i++) {
      const at = new Date(sliceStart + Math.random() * (sliceEnd - sliceStart));
      const dueBefore = new Date(at.getTime() - Math.max(program.cooldownMinutes, 120) * MINUTE_MS);
      // People who are "due" (long since their last visit relative to their habit) are likelier to show up.
      const candidates = await db
        .select()
        .from(cards)
        .where(
          and(
            eq(cards.businessId, business.id),
            isNull(cards.removedAt),
            isNull(cards.blockedAt),
            or(isNull(cards.lastVisitAt), lt(cards.lastVisitAt, dueBefore)),
          ),
        )
        .orderBy(sql`random()`)
        .limit(12);
      if (candidates.length === 0) continue;
      const weight = (card: (typeof candidates)[number]) => {
        if (!card.lastVisitAt) return 0.3;
        const daysSince = (at.getTime() - card.lastVisitAt.getTime()) / DAY_MS;
        if (daysSince > 45) return 0.05;
        return Math.min(3, daysSince / Math.max(1, card.avgGapDays ?? 7));
      };
      const total = candidates.reduce((sum, card) => sum + weight(card), 0);
      let point = Math.random() * total;
      const chosen = candidates.find((card) => (point -= weight(card)) < 0) ?? candidates[0];

      const waiting = await availableRewards(db, chosen.id, at);
      if (waiting.length > 0 && Math.random() < 0.65) {
        const redeemed = await redeemReward(db, {
          cardId: chosen.id,
          source: "tap",
          tapKeyId: tapKey?.id ?? null,
          now: new Date(at.getTime() - 30_000),
        });
        if (redeemed.ok) summary.redemptions += 1;
      }
      const stamped = await addStamps(db, {
        cardId: chosen.id,
        source: "tap",
        tapKeyId: tapKey?.id ?? null,
        proof: "static",
        amountCents: Math.random() < 0.3 ? Math.round((business.avgOrderValueCents * (0.6 + Math.random() * 1.3)) / 25) * 25 : null,
        enforceCooldown: true,
        now: at,
      });
      if (stamped.ok) summary.visits += 1;
    }

    const joins = poisson(joinsPerOpenHour * hours * level);
    for (let i = 0; i < joins; i++) {
      const at = new Date(sliceStart + Math.random() * (sliceEnd - sliceStart));
      const { consumerId } = await registerDevice(db, { platform: "web" });
      const named = Math.random() < 0.7;
      const first = FIRST_NAMES[Math.floor(Math.random() * FIRST_NAMES.length)];
      const initial = LAST_INITIALS[Math.floor(Math.random() * LAST_INITIALS.length)];
      const joined = await joinProgram(db, {
        ctx,
        consumerId,
        source: "tap",
        isVisit: true,
        marketingOptIn: Math.random() > 0.06,
        displayName: named ? `${first} ${initial}.` : null,
        tapKeyId: tapKey?.id ?? null,
        now: at,
      });
      if (joined.created) summary.joins += 1;
    }
  }
}

/**
 * Keeps the demo businesses busy with simulated customers, using the same join, stamp
 * and redeem code paths real customers use. It only ever touches businesses flagged
 * `isDemo`, and the dashboard labels those as demo data. Turn it off with
 * LOOP_DEMO_SIMULATOR=false.
 */
export async function runDemoSimulator(db: Db, now: Date): Promise<DemoSimSummary> {
  const summary: DemoSimSummary = { enabled: envFlag("LOOP_DEMO_SIMULATOR", true), visits: 0, joins: 0, redemptions: 0 };
  if (!summary.enabled) return summary;

  const [cursorRow] = await db.select().from(appMeta).where(eq(appMeta.key, CURSOR_KEY)).limit(1);
  const stored = (cursorRow?.value as { at?: string } | undefined)?.at;
  const cursor = stored ? new Date(stored) : now;
  const from = new Date(Math.max(cursor.getTime(), now.getTime() - MAX_CATCH_UP_MS));
  if (now.getTime() - from.getTime() < 30_000) {
    if (!cursorRow) await db.insert(appMeta).values({ key: CURSOR_KEY, value: { at: now.toISOString() } });
    return summary;
  }

  // Claim the time span first, so two overlapping runs can't both simulate it.
  await db
    .insert(appMeta)
    .values({ key: CURSOR_KEY, value: { at: now.toISOString() }, updatedAt: now })
    .onConflictDoUpdate({ target: appMeta.key, set: { value: { at: now.toISOString() }, updatedAt: now } });

  const demo = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(and(eq(businesses.isDemo, true), eq(businesses.status, "live")));
  for (const ctx of demo) await simulateBusiness(db, ctx, from, now, summary);
  return summary;
}
