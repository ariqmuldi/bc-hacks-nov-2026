import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { businesses, campaigns, cardOffers, cards, events, messages, offers, rewards, users } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { DAY_MS, MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { ensureCampaignTemplates } from "./automations";
import { createBusiness } from "./businesses";
import {
  addStamps,
  adjustStamps,
  availableRewards,
  joinProgram,
  loadProgramContext,
  redeemReward,
  registerDevice,
  resetCardStamps,
  undoEvent,
} from "./cards";

const actor: Actor = { type: "user", id: "usr_test", name: "Test Owner" };
// A weekday at noon in Vancouver, well outside quiet hours.
const T0 = new Date("2026-11-18T20:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * MINUTE_MS);
const days = (n: number) => new Date(T0.getTime() + n * DAY_MS);

let db: Db;
let business: Business;
let program: Program;

async function newMember(at: Date, isVisit = true) {
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  const joined = await joinProgram(db, {
    ctx,
    consumerId,
    source: isVisit ? "tap" : "app",
    isVisit,
    marketingOptIn: true,
    now: at,
  });
  return joined.card;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_test", email: "owner@example.com", name: "Test Owner", passwordHash: "x" });
  business = await createBusiness(db, {
    ownerUserId: "usr_test",
    name: "Test Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, business.id));
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  business = ctx.business;
  program = ctx.program;
});

describe("joining", () => {
  it("creates a card with the welcome stamp and a welcome message", async () => {
    const card = await newMember(T0);
    expect(card.stamps).toBe(1);
    expect(card.visitCount).toBe(1);
    expect(card.currentMessage).toContain("Welcome to Test Café");
    const log = await db.select().from(events).where(eq(events.cardId, card.id));
    expect(log.map((event) => event.type)).toEqual(["join"]);
  });

  it("returns the same card when the consumer joins twice", async () => {
    const { consumerId } = await registerDevice(db, { platform: "ios" });
    const ctx = await loadProgramContext(db, business.id);
    if (!ctx) throw new Error("missing context");
    const input = { ctx, consumerId, source: "app" as const, isVisit: false, marketingOptIn: true, now: T0 };
    const first = await joinProgram(db, input);
    const second = await joinProgram(db, input);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.card.id).toBe(first.card.id);
    expect(first.card.visitCount).toBe(0);
    expect(first.card.lastVisitAt).toBeNull();
  });
});

describe("stamping", () => {
  it("enforces the cooldown for taps but not for staff", async () => {
    const card = await newMember(T0);
    const tooSoon = await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: minutes(5) });
    expect(tooSoon.ok).toBe(false);
    if (!tooSoon.ok && tooSoon.reason === "cooldown") expect(tooSoon.retryAfterSeconds).toBe(25 * 60);
    else throw new Error("expected a cooldown");

    const byStaff = await addStamps(db, {
      cardId: card.id,
      source: "staff",
      enforceCooldown: false,
      actor: { type: "staff", id: "stf_1", name: "Maya" },
      now: minutes(6),
    });
    expect(byStaff.ok).toBe(true);
    if (byStaff.ok) {
      expect(byStaff.card.stamps).toBe(2);
      expect(byStaff.message.body).toBe("2/10. 8 more for a free coffee.");
    }
  });

  it("stops at the daily maximum", async () => {
    const card = await newMember(T0);
    // Welcome stamp counts as 1 of the 4 allowed today.
    const group = await addStamps(db, {
      cardId: card.id,
      source: "staff",
      quantity: 5,
      enforceCooldown: false,
      now: minutes(1),
    });
    expect(group.ok && group.earned).toBe(3);
    expect(group.ok && group.limitedByDailyMax).toBe(true);
    const again = await addStamps(db, { cardId: card.id, source: "staff", enforceCooldown: false, now: minutes(2) });
    expect(again).toMatchObject({ ok: false, reason: "daily_limit" });
    const nextDay = await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(1) });
    expect(nextDay.ok && nextDay.card.stamps).toBe(5);
  });

  it("earns a reward at a full card, carries extra stamps over, and redeems exactly once", async () => {
    const card = await newMember(T0);
    let last = card;
    for (let day = 1; day <= 9; day++) {
      const result = await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(day) });
      if (!result.ok) throw new Error(`stamp failed on day ${day}: ${result.reason}`);
      last = result.card;
      if (day === 9) {
        expect(result.rewardsEarned).toBe(1);
        expect(result.message.body).toBe("Your free coffee is ready. Grab it anytime.");
      }
    }
    expect(last.stamps).toBe(0);
    expect(last.visitCount).toBe(10);
    expect(last.avgGapDays).toBeCloseTo(1, 5);

    const waiting = await availableRewards(db, card.id, days(9));
    expect(waiting).toHaveLength(1);
    expect(waiting[0].expiresAt?.getTime()).toBe(days(9).getTime() + 90 * DAY_MS);

    const redeemed = await redeemReward(db, { cardId: card.id, source: "tap", now: days(10) });
    expect(redeemed.ok).toBe(true);
    const twice = await redeemReward(db, { cardId: card.id, source: "tap", now: days(10) });
    expect(twice).toEqual({ ok: false, reason: "no_reward" });
  });

  it("applies a targeted double-stamps offer once", async () => {
    const card = await newMember(T0);
    const offerId = newId("off");
    await db.insert(offers).values({
      id: offerId,
      businessId: business.id,
      title: "Double stamps",
      description: "Earn 2 stamps on your next visit.",
      kind: "double_stamps",
      scope: "targeted",
      startsAt: T0,
    });
    await db.insert(cardOffers).values({
      id: newId("cof"),
      cardId: card.id,
      offerId,
      businessId: business.id,
      assignedAt: T0,
      expiresAt: days(7),
    });
    const first = await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(1) });
    expect(first.ok && first.earned).toBe(2);
    expect(first.ok && first.offerApplied?.title).toBe("Double stamps");
    expect(first.ok && first.message.body).toContain("+1 bonus (Double stamps)");
    const second = await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(2) });
    expect(second.ok && second.earned).toBe(1);
    expect(second.ok && second.offerApplied).toBeNull();
  });
});

describe("manual changes", () => {
  it("adjusts stamps with a reason and never goes below zero", async () => {
    const card = await newMember(T0);
    const removed = await adjustStamps(db, {
      businessId: business.id,
      cardId: card.id,
      delta: -5,
      reason: "Stamped by mistake",
      actor,
      notify: false,
      now: minutes(1),
    });
    expect(removed).toMatchObject({ ok: true, appliedDelta: -1 });
    const nothing = await adjustStamps(db, {
      businessId: business.id,
      cardId: card.id,
      delta: -1,
      reason: "Again",
      actor,
      notify: false,
      now: minutes(2),
    });
    expect(nothing).toEqual({ ok: false, reason: "no_change" });
  });

  it("refuses to adjust a card that belongs to another business", async () => {
    const card = await newMember(T0);
    const result = await adjustStamps(db, {
      businessId: "biz_someone_else",
      cardId: card.id,
      delta: 3,
      reason: "Nope",
      actor,
      notify: false,
      now: minutes(1),
    });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("resets a card to zero, voiding unused rewards and logging why", async () => {
    const card = await newMember(T0);
    await adjustStamps(db, {
      businessId: business.id,
      cardId: card.id,
      delta: program.stampsRequired + 2,
      reason: "Demo stamps",
      actor,
      notify: false,
      now: minutes(1),
    });

    const leftOver = (card.stamps + program.stampsRequired + 2) % program.stampsRequired;
    expect(leftOver).toBeGreaterThan(0);

    const reset = await resetCardStamps(db, { businessId: business.id, cardId: card.id, actor, now: minutes(2) });
    expect(reset).toMatchObject({ ok: true, removedStamps: leftOver, voidedRewards: 1 });
    if (!reset.ok) return;
    expect(reset.card.stamps).toBe(0);
    expect(reset.card.currentMessage).toBe(`Your card was updated. You're at 0/${program.stampsRequired}.`);
    expect(await availableRewards(db, card.id, minutes(3))).toHaveLength(0);
    const logged = await db.select().from(events).where(eq(events.cardId, card.id));
    expect(logged.filter((event) => event.type === "adjust" && event.stampsDelta === -leftOver)).toHaveLength(1);
    expect(logged.filter((event) => event.type === "reward_voided")).toHaveLength(1);

    const again = await resetCardStamps(db, { businessId: business.id, cardId: card.id, actor, now: minutes(4) });
    expect(again).toEqual({ ok: false, reason: "no_change" });
  });

  it("refuses to reset a card that belongs to another business", async () => {
    const card = await newMember(T0);
    const result = await resetCardStamps(db, { businessId: "biz_someone_else", cardId: card.id, actor, now: minutes(1) });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("undoes a stamp that completed a card, taking the unused reward back", async () => {
    const card = await newMember(T0);
    await adjustStamps(db, {
      businessId: business.id,
      cardId: card.id,
      delta: 8,
      reason: "Paper card transfer",
      actor,
      notify: false,
      now: minutes(1),
    });
    const completing = await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(1) });
    if (!completing.ok) throw new Error("stamp failed");
    expect(completing.rewardsEarned).toBe(1);
    expect(completing.card.stamps).toBe(0);

    const tooLate = await undoEvent(db, {
      businessId: business.id,
      eventId: completing.eventId,
      actor,
      now: new Date(days(1).getTime() + 11 * MINUTE_MS),
    });
    expect(tooLate).toEqual({ ok: false, reason: "too_late" });

    const undone = await undoEvent(db, {
      businessId: business.id,
      eventId: completing.eventId,
      actor,
      now: new Date(days(1).getTime() + 2 * MINUTE_MS),
    });
    expect(undone.ok && undone.card.stamps).toBe(9);
    expect(undone.ok && undone.card.visitCount).toBe(1);
    expect(await availableRewards(db, card.id, days(2))).toHaveLength(0);
    const voided = await db.select().from(rewards).where(eq(rewards.cardId, card.id));
    expect(voided[0].voidedAt).not.toBeNull();
  });
});

describe("campaign attribution", () => {
  it("credits a visit to a marketing message inside its conversion window, once", async () => {
    await ensureCampaignTemplates(db, business, "recommended");
    const [winBack] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, "win_back")));
    const card = await newMember(T0);
    const messageId = newId("msg");
    await db.insert(messages).values({
      id: messageId,
      businessId: business.id,
      cardId: card.id,
      campaignId: winBack.id,
      variantId: "a",
      kind: "marketing",
      body: "We miss you!",
      status: "sent",
      sentAt: days(20),
      createdAt: days(20),
    });
    await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(23) });
    const [credited] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(credited.convertedAt?.getTime()).toBe(days(23).getTime());
    expect(credited.conversionAmountCents).toBe(business.avgOrderValueCents);

    await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(24) });
    const [unchanged] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(unchanged.convertedAt?.getTime()).toBe(days(23).getTime());
  });

  it("does not credit a visit after the window has closed", async () => {
    const [winBack] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, "win_back")));
    const card = await newMember(T0);
    const messageId = newId("msg");
    await db.insert(messages).values({
      id: messageId,
      businessId: business.id,
      cardId: card.id,
      campaignId: winBack.id,
      kind: "marketing",
      body: "We miss you!",
      status: "holdout",
      createdAt: days(20),
    });
    await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: true, now: days(28) });
    const [message] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(message.convertedAt).toBeNull();
  });
});

describe("program context", () => {
  it("counts cards per business", async () => {
    const all = await db.select().from(cards).where(eq(cards.businessId, business.id));
    expect(all.length).toBeGreaterThan(8);
    expect(program.stampsRequired).toBe(10);
  });
});
