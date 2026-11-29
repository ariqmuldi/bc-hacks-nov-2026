import { and, eq, isNull, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { SEGMENTS } from "@/lib/db/json-types";
import { businesses, campaigns, cards, events, messages, programs, rewards, staffMembers, tapKeys } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { runAutomations } from "@/lib/services/automations";
import { listCustomers, segmentCounts } from "@/lib/services/customers";
import { DAY_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { seedDemo } from "./seed";
import { SEED_BUSINESSES } from "./seed-data";

// Noon in Vancouver on a Saturday.
const NOW = new Date("2026-11-28T20:00:00.000Z");

let db: Db;
let cafe: Business;
let program: Program;

beforeAll(async () => {
  db = await createTestDb();
  await seedDemo(db, NOW);
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.slug, "the-library-cafe"));
  cafe = found.business;
  program = found.program;
});

describe("demo seed", () => {
  it("shows tap keys and staff as used when the event log says so", async () => {
    const [counter] = await db
      .select()
      .from(tapKeys)
      .where(and(eq(tapKeys.businessId, cafe.id), eq(tapKeys.name, "Front counter")));
    const [logged] = await db
      .select({ taps: sql<number>`count(*)::int` })
      .from(events)
      .where(and(eq(events.tapKeyId, counter.id), sql`${events.type} in ('join', 'stamp')`));
    expect(counter.tapCount).toBeGreaterThan(0);
    expect(counter.tapCount).toBe(logged.taps);
    expect(counter.lastUsedAt).not.toBeNull();
    const staff = await db.select().from(staffMembers).where(eq(staffMembers.businessId, cafe.id));
    expect(staff.every((member) => member.lastActiveAt !== null)).toBe(true);
  });

  it("creates every demo business, live and verified", async () => {
    const all = await db.select().from(businesses);
    expect(all).toHaveLength(SEED_BUSINESSES.length);
    expect(all.every((business) => business.status === "live" && business.verifiedAt !== null)).toBe(true);
  });

  it("keeps each card's totals consistent with its event log", async () => {
    const list = await db.select().from(cards).where(eq(cards.businessId, cafe.id));
    // Members who join later in the simulated week don't exist yet.
    expect(list.length).toBeLessThanOrEqual(SEED_BUSINESSES[0].members);
    expect(list.length).toBeGreaterThan(SEED_BUSINESSES[0].members * 0.9);
    const totals = await db
      .select({
        cardId: events.cardId,
        stamps: sql<number>`sum(${events.stampsDelta}) filter (where ${events.type} in ('join', 'stamp'))::int`,
        visits: sql<number>`count(*) filter (where ${events.isVisit})::int`,
        earned: sql<number>`count(*) filter (where ${events.type} = 'reward_earned')::int`,
      })
      .from(events)
      .where(eq(events.businessId, cafe.id))
      .groupBy(events.cardId);
    const byCard = new Map(totals.map((row) => [row.cardId, row]));
    for (const card of list) {
      const total = byCard.get(card.id);
      expect(total, `events for ${card.id}`).toBeDefined();
      if (!total) continue;
      expect(card.lifetimeStamps).toBe(total.stamps);
      expect(card.visitCount).toBe(total.visits);
      expect(card.stamps).toBe(total.stamps - total.earned * program.stampsRequired);
      expect(card.stamps).toBeGreaterThanOrEqual(0);
      expect(card.stamps).toBeLessThan(program.stampsRequired);
    }
  });

  it("never records anything in the future", async () => {
    const [latest] = await db.select({ at: sql<number>`(extract(epoch from max(${events.createdAt})) * 1000)::float8` }).from(events);
    expect(latest.at).toBeLessThanOrEqual(NOW.getTime());
  });

  it("gives the win-back campaign a measurable lift over its holdout group", async () => {
    const [winBack] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.businessId, cafe.id), eq(campaigns.templateKey, "win_back")));
    const stats = await db
      .select({
        status: messages.status,
        total: sql<number>`count(*)::int`,
        converted: sql<number>`count(${messages.convertedAt})::int`,
      })
      .from(messages)
      .where(eq(messages.campaignId, winBack.id))
      .groupBy(messages.status);
    const sent = stats.find((row) => row.status === "sent");
    const holdout = stats.find((row) => row.status === "holdout");
    expect(sent?.total ?? 0).toBeGreaterThan(30);
    expect(holdout?.total ?? 0).toBeGreaterThan(2);
    if (!sent || !holdout) return;
    expect(sent.converted / sent.total).toBeGreaterThan(holdout.converted / holdout.total);
  });
});

describe("segments", () => {
  it("has members in every segment and SQL counts that match the listing", async () => {
    const counts = await segmentCounts(db, cafe, program, NOW);
    for (const segment of SEGMENTS) {
      expect(counts[segment], segment).toBeGreaterThan(0);
      const listed = await listCustomers(db, { business: cafe, program, segment, now: NOW, limit: 500 });
      expect(listed.total, `${segment} total`).toBe(counts[segment]);
      expect(listed.rows.length).toBe(counts[segment]);
      if (segment !== "all") {
        // The JavaScript classifier must agree with the SQL filter for every row.
        for (const row of listed.rows) expect(row.segments, `${row.id} in ${segment}`).toContain(segment);
      }
    }
  });

  it("searches by name and sorts by visits", async () => {
    const top = await listCustomers(db, { business: cafe, program, segment: "all", sort: "visits", now: NOW, limit: 5 });
    expect(top.rows[0].visitCount).toBeGreaterThanOrEqual(top.rows[4].visitCount);
    const named = top.rows.find((row) => row.displayName);
    if (!named?.displayName) return;
    const found = await listCustomers(db, {
      business: cafe,
      program,
      segment: "all",
      search: named.displayName.slice(0, 4),
      now: NOW,
    });
    expect(found.rows.some((row) => row.id === named.id)).toBe(true);
  });
});

describe("automation run", () => {
  it("sends each trigger occurrence once and respects the weekly cap", async () => {
    const first = await runAutomations(db, NOW);
    expect(first.businesses).toBe(SEED_BUSINESSES.length);
    expect(first.sent + first.holdout).toBeGreaterThan(0);

    const second = await runAutomations(db, new Date(NOW.getTime() + 60_000));
    expect(second.sent).toBe(0);
    expect(second.holdout).toBe(0);

    const perCard = await db
      .select({ cardId: messages.cardId, count: sql<number>`count(*)::int` })
      .from(messages)
      .where(
        and(
          eq(messages.kind, "marketing"),
          eq(messages.status, "sent"),
          sql`${messages.sentAt} >= ${new Date(NOW.getTime() - 7 * DAY_MS).toISOString()}::timestamptz`,
        ),
      )
      .groupBy(messages.cardId);
    expect(Math.max(...perCard.map((row) => row.count))).toBeLessThanOrEqual(2);
  });

  it("queues instead of sending during quiet hours, then sends in the morning", async () => {
    // 11pm Vancouver time, a week later, so new trigger occurrences exist.
    const night = new Date("2026-12-06T07:00:00.000Z");
    const run = await runAutomations(db, night);
    expect(run.sent).toBe(0);
    expect(run.queued).toBeGreaterThan(0);
    const morning = new Date("2026-12-06T17:05:00.000Z");
    const flushed = await runAutomations(db, morning);
    expect(flushed.flushed).toBeGreaterThan(0);
    const [stillQueued] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(eq(messages.status, "queued"), sql`${messages.scheduledFor} <= ${morning.toISOString()}::timestamptz`));
    expect(stillQueued.count).toBe(0);
  });

  it("only messages cards that are still eligible", async () => {
    const offenders = await db
      .select({ id: messages.id })
      .from(messages)
      .innerJoin(cards, eq(cards.id, messages.cardId))
      .where(
        and(
          eq(messages.kind, "marketing"),
          eq(messages.status, "sent"),
          sql`${messages.sentAt} >= ${NOW.toISOString()}::timestamptz`,
          eq(cards.marketingOptIn, false),
        ),
      );
    expect(offenders).toHaveLength(0);
    const expiring = await db.select().from(rewards).where(and(eq(rewards.businessId, cafe.id), isNull(rewards.redeemedAt)));
    expect(expiring.length).toBeGreaterThan(0);
  });
});
