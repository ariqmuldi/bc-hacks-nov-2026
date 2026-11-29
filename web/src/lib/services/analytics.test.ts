import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, events, messages, programs } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { seedDemo } from "@/lib/db/seed";
import { measureLift, pickWinner, relativeChange, twoProportionZ } from "@/lib/domain/stats";
import { DAY_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import {
  campaignStats,
  cohortRetention,
  dailySeries,
  engagement,
  hourlyHeatmap,
  membership,
  monthlySummary,
  overview,
  periodsFor,
  recentActivity,
  rewardStats,
  roiSummary,
} from "./analytics";
import { digestFacts, ruleDigest, writeMessageVariants } from "./assistant";
import { recommendations } from "./recommendations";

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

describe("lift statistics", () => {
  it("measures lift against a holdout and scales it to the treated group", () => {
    const lift = measureLift(200, 80, 50, 10);
    expect(lift.treatedRate).toBeCloseTo(0.4);
    expect(lift.holdoutRate).toBeCloseTo(0.2);
    expect(lift.liftPoints).toBeCloseTo(0.2);
    expect(lift.incrementalVisits).toBeCloseTo(40);
    expect(lift.confidence).toBe("high");
  });

  it("refuses to judge small samples or campaigns without a holdout", () => {
    expect(measureLift(10, 5, 3, 0).confidence).toBe("none");
    const noHoldout = measureLift(100, 40, 0, 0);
    expect(noHoldout.liftPoints).toBeNull();
    expect(noHoldout.incrementalVisits).toBeNull();
    expect(noHoldout.confidence).toBe("none");
  });

  it("calls a small difference an early signal", () => {
    expect(measureLift(100, 42, 40, 16).confidence).toBe("low");
    expect(twoProportionZ(50, 100, 50, 100)).toBe(0);
  });

  it("picks the better A/B variant", () => {
    expect(pickWinner([{ id: "a", sent: 100, converted: 20 }, { id: "b", sent: 100, converted: 45 }])).toEqual({
      winnerId: "b",
      confidence: "high",
    });
    expect(pickWinner([{ id: "a", sent: 5, converted: 1 }, { id: "b", sent: 4, converted: 3 }])?.confidence).toBe("none");
    expect(pickWinner([{ id: "a", sent: 10, converted: 1 }])).toBeNull();
  });

  it("handles a zero baseline", () => {
    expect(relativeChange(10, 0)).toBeNull();
    expect(relativeChange(15, 10)).toBeCloseTo(0.5);
  });
});

describe("analytics on the demo café", () => {
  it("agrees with the raw event log", async () => {
    const { current } = periodsFor("30d", NOW, cafe.timezone);
    const stats = await overview(db, cafe, current);
    const [raw] = await db
      .select({ visits: sql<number>`count(*)::int` })
      .from(events)
      .where(
        and(
          eq(events.businessId, cafe.id),
          eq(events.isVisit, true),
          sql`${events.createdAt} >= ${current.start.toISOString()}::timestamptz`,
          sql`${events.createdAt} < ${current.end.toISOString()}::timestamptz`,
        ),
      );
    expect(stats.visits).toBe(raw.visits);
    expect(stats.visits).toBeGreaterThan(300);
    expect(stats.memberRevenueCents).toBeGreaterThan(stats.visits * 300);
    expect(stats.estimatedShare).toBeGreaterThan(0.4);
    expect(stats.estimatedShare).toBeLessThan(1);

    // The daily chart and the heatmap must add up to the same visits as the headline number.
    const series = await dailySeries(db, cafe, 30, NOW);
    expect(series).toHaveLength(30);
    expect(series.reduce((sum, point) => sum + point.visits, 0)).toBe(stats.visits);
    expect(series.reduce((sum, point) => sum + point.joins, 0)).toBe(stats.newMembers);
    expect(series.reduce((sum, point) => sum + point.revenueCents, 0)).toBe(stats.memberRevenueCents);
  });

  it("builds a heatmap with weekdays busier than weekends", async () => {
    const heat = await hourlyHeatmap(db, cafe, 28, NOW);
    const perDay = heat.values.map((row) => row.reduce((sum, value) => sum + value, 0));
    const weekdayAverage = perDay.slice(0, 5).reduce((sum, value) => sum + value, 0) / 5;
    const weekendAverage = (perDay[5] + perDay[6]) / 2;
    expect(weekdayAverage).toBeGreaterThan(weekendAverage);
    expect(heat.busiest?.visits ?? 0).toBeGreaterThan(heat.slowest?.visits ?? 0);
    expect(heat.startHour).toBeGreaterThanOrEqual(6);
    expect(heat.endHour).toBeLessThanOrEqual(18);
  });

  it("reports membership, rewards and engagement that hang together", async () => {
    const members = await membership(db, cafe, NOW);
    expect(members.issued).toBe(members.active + members.removed);
    expect(members.visited30d).toBeLessThanOrEqual(members.active);

    const rewards = await rewardStats(db, cafe, NOW);
    expect(rewards.redeemed).toBeLessThanOrEqual(rewards.earned);
    expect(rewards.earned).toBe(rewards.redeemed + rewards.outstanding + rewards.expired);
    expect(rewards.outstandingValueCents).toBe(rewards.outstanding * program.rewardValueCents);

    const engaged = await engagement(db, cafe, NOW);
    expect(engaged.repeatRate).toBeGreaterThan(0.5);
    expect(engaged.repeatRate).toBeLessThanOrEqual(1);
    expect(engaged.avgDaysBetweenVisits ?? 0).toBeGreaterThan(1);

    const months = await monthlySummary(db, cafe, 4, NOW);
    expect(months).toHaveLength(4);
    expect(months[0].label).toBe("November 2026");
    expect(months[1].label).toBe("October 2026");

    const cohorts = await cohortRetention(db, cafe, NOW);
    expect(cohorts.length).toBeGreaterThan(2);
    for (const cohort of cohorts) for (const share of cohort.retained) expect(share).toBeLessThanOrEqual(1);
  });

  it("derives campaign results from the message log", async () => {
    const stats = await campaignStats(db, cafe, program);
    const winBack = stats.find((entry) => entry.campaign.templateKey === "win_back");
    if (!winBack) throw new Error("no win-back campaign");
    const rowsFor = await db.select().from(messages).where(eq(messages.campaignId, winBack.campaign.id));
    expect(winBack.sent).toBe(rowsFor.filter((row) => row.status === "sent").length);
    expect(winBack.holdout).toBe(rowsFor.filter((row) => row.status === "holdout").length);
    expect(winBack.converted).toBe(rowsFor.filter((row) => row.status === "sent" && row.convertedAt).length);
    expect(winBack.variants.reduce((sum, variant) => sum + variant.sent, 0)).toBe(winBack.sent);
    expect(winBack.lift.liftPoints ?? 0).toBeGreaterThan(0);
    expect(winBack.incrementalRevenueCents ?? 0).toBeGreaterThan(0);
    expect(winBack.offersRedeemed).toBeGreaterThan(0);

    const roi = await roiSummary(db, cafe, program, new Date(NOW.getTime() - 30 * DAY_MS));
    expect(roi.incrementalRevenueCents).toBeGreaterThan(0);
    expect(roi.incrementalRevenueCents).toBeLessThan(roi.campaignRevenueCents);
    expect(roi.unmeasuredCampaigns).toBe(0);
  });

  it("lists activity newest first and filters by type", async () => {
    const all = await recentActivity(db, cafe, { limit: 20 });
    expect(all).toHaveLength(20);
    for (let i = 1; i < all.length; i++) {
      expect(all[i - 1].createdAt.getTime()).toBeGreaterThanOrEqual(all[i].createdAt.getTime());
    }
    const redemptions = await recentActivity(db, cafe, { limit: 10, types: ["redeem"] });
    expect(redemptions.length).toBeGreaterThan(0);
    expect(redemptions.every((row) => row.type === "redeem")).toBe(true);
  });
});

describe("assistant without an AI key", () => {
  it("writes the weekly summary from the numbers", async () => {
    const facts = await digestFacts(db, cafe, program, NOW);
    const digest = ruleDigest(cafe, program, facts);
    expect(digest.source).toBe("rules");
    expect(digest.points[0]).toContain(`${facts.visits.toLocaleString("en-CA")} member visits`);
    expect(digest.points.join(" ")).toContain("free coffee");
  });

  it("suggests actions with real numbers and falls back to templates for copy", async () => {
    const list = await recommendations(db, cafe, program, NOW);
    expect(list.length).toBeGreaterThan(0);
    for (const item of list) {
      expect(item.action.href.startsWith("/")).toBe(true);
      expect(item.title.length).toBeGreaterThan(10);
    }
    const copy = await writeMessageVariants(cafe, program, { goal: "announcement", details: "Gingerbread latte is back" });
    expect(copy.source).toBe("templates");
    expect(copy.variants).toHaveLength(3);
    expect(copy.variants[0]).toBe("Gingerbread latte is back. Come try it this week.");
  });
});
