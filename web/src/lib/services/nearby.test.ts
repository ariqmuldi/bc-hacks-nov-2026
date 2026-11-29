import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import type { CampaignTrigger, Segment } from "@/lib/db/json-types";
import { businesses, campaigns, cards, messages, users } from "@/lib/db/schema";
import type { Business, Campaign, Card } from "@/lib/db/schema";
import { createTestDb } from "@/test/db";
import { createBusiness } from "./businesses";
import { createAutomation, setAutomationActive } from "./campaigns";
import { joinProgram, loadProgramContext, registerDevice, setMarketingOptIn } from "./cards";
import { nearbyPromotionsForCard, triggerNearbyPromotion } from "./nearby";

const actor: Actor = { type: "user", id: "usr_nearby", name: "Nearby Owner" };
// Tuesday 2026-12-01 in Vancouver (UTC-8): 3pm, and 11pm (inside default quiet hours).
const AFTERNOON = new Date("2026-12-01T23:00:00.000Z");
const NIGHT = new Date("2026-12-02T07:00:00.000Z");
const DAY_MS = 86_400_000;

const library = { id: "s1", label: "Koerner Library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200 };

let db: Db;
let business: Business;
let other: Business;

async function newBusiness(name: string): Promise<Business> {
  const created = await createBusiness(db, {
    ownerUserId: actor.id ?? "usr_nearby",
    name,
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: AFTERNOON,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  return { ...created, status: "live" };
}

async function member(target: Business = business): Promise<{ card: Card; consumerId: string }> {
  const { consumerId } = await registerDevice(db, { platform: "ios" });
  const ctx = await loadProgramContext(db, target.id);
  if (!ctx) throw new Error("missing context");
  const joined = await joinProgram(db, {
    ctx,
    consumerId,
    source: "app",
    isVisit: false,
    marketingOptIn: true,
    now: new Date(AFTERNOON.getTime() - 3 * DAY_MS),
  });
  return { card: joined.card, consumerId };
}

async function nearbyPromotion(
  options: { trigger?: Partial<Extract<CampaignTrigger, { type: "nearby" }>>; segment?: Segment; body?: string } = {},
): Promise<Campaign> {
  const created = await createAutomation(db, {
    business,
    automation: {
      name: "Library rush",
      segment: options.segment ?? "all",
      trigger: { type: "nearby", spots: [library], activeHours: null, ...options.trigger },
      variants: [{ id: "a", body: options.body ?? "Studying late? {stamps}/{required} at {business}.", weight: 1 }],
      offerTemplate: null,
      holdoutPercent: 0,
      priority: 65,
      cooldownDays: 1,
      active: true,
    },
    actor,
    now: AFTERNOON,
  });
  if (!created.ok) throw new Error(created.reason);
  return created.campaign;
}

async function reload(card: Card): Promise<Card> {
  const [fresh] = await db.select().from(cards).where(eq(cards.id, card.id));
  return fresh;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_nearby", email: "nearby@example.com", name: "Nearby Owner", passwordHash: "x" });
  business = await newBusiness("Spot Café");
  other = await newBusiness("Other Café");
});

describe("nearbyPromotionsForCard", () => {
  it("lists running nearby promotions for a member who takes promotions", async () => {
    const promotion = await nearbyPromotion();
    const { card } = await member();
    const listed = await nearbyPromotionsForCard(db, card, AFTERNOON);
    expect(listed.map((campaign) => campaign.id)).toContain(promotion.id);
  });

  it("keeps the audience the owner picked", async () => {
    const promotion = await nearbyPromotion({ segment: "reward_waiting" });
    expect(promotion.audience.segment).toBe("reward_waiting");
    const { card } = await member();
    const listed = await nearbyPromotionsForCard(db, card, AFTERNOON);
    expect(listed.map((campaign) => campaign.id)).not.toContain(promotion.id);
  });

  it("leaves out paused promotions, other businesses and people who opted out", async () => {
    const paused = await nearbyPromotion();
    await setAutomationActive(db, { businessId: business.id, campaignId: paused.id, active: false, actor, now: AFTERNOON });
    const { card } = await member();
    expect((await nearbyPromotionsForCard(db, card, AFTERNOON)).map((campaign) => campaign.id)).not.toContain(paused.id);

    const { card: elsewhere } = await member(other);
    expect(await nearbyPromotionsForCard(db, elsewhere, AFTERNOON)).toEqual([]);

    const optedOut = await setMarketingOptIn(db, card.id, false, AFTERNOON);
    if (!optedOut) throw new Error("missing card");
    expect(await nearbyPromotionsForCard(db, optedOut, AFTERNOON)).toEqual([]);
  });
});

describe("triggerNearbyPromotion", () => {
  it("sends the message without touching the card's offer area", async () => {
    const promotion = await nearbyPromotion();
    const { card, consumerId } = await member();
    const before = await reload(card);

    const result = await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: AFTERNOON });
    expect(result.status).toBe("sent");
    if (result.status !== "sent") return;
    expect(result.message.body).toBe("Studying late? 1/10 at Spot Café.");
    expect(result.message.status).toBe("sent");
    expect(result.message.campaignId).toBe(promotion.id);

    const after = await reload(card);
    expect(after.currentMessage).toBe(before.currentMessage);
    expect(after.passUpdatedAt.getTime()).toBe(before.passUpdatedAt.getTime());
  });

  it("sends a given promotion at most once a day", async () => {
    const promotion = await nearbyPromotion();
    const { consumerId } = await member();
    const first = await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: AFTERNOON });
    expect(first.status).toBe("sent");
    const sameDay = await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: new Date(AFTERNOON.getTime() + 3_600_000) });
    // Same day: the same message comes back (a lost response can be retried), and nothing new is sent.
    expect(sameDay.status).toBe("sent");
    if (first.status === "sent" && sameDay.status === "sent") expect(sameDay.message.id).toBe(first.message.id);
    expect(await db.select().from(messages).where(eq(messages.campaignId, promotion.id))).toHaveLength(1);
    // 10am the next day: a new local day, but still inside the one-day cooldown.
    const nextMorning = await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: new Date(AFTERNOON.getTime() + 19 * 3_600_000) });
    expect(nextMorning).toEqual({ status: "suppressed", reason: "cooldown" });
  });

  it("stays quiet outside the promotion's hours and records nothing", async () => {
    const promotion = await nearbyPromotion({ trigger: { activeHours: { weekdays: [2], startHour: 9, endHour: 12 } } });
    const { card, consumerId } = await member();
    const result = await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: AFTERNOON });
    expect(result).toEqual({ status: "suppressed", reason: "outside_hours" });
    expect(await db.select().from(messages).where(eq(messages.campaignId, promotion.id))).toEqual([]);
    expect((await nearbyPromotionsForCard(db, card, AFTERNOON)).map((campaign) => campaign.id)).toContain(promotion.id);
  });

  it("skips instead of queueing during quiet hours, and stores nothing about the walk-by", async () => {
    const promotion = await nearbyPromotion();
    const { consumerId } = await member();
    for (let i = 0; i < 3; i++) {
      const result = await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: new Date(NIGHT.getTime() + i * 60_000) });
      expect(result).toEqual({ status: "suppressed", reason: "quiet_hours" });
    }
    // A refused walk-by leaves no trace of when someone was near the spot (PRD SEC-12).
    expect(await db.select().from(messages).where(eq(messages.campaignId, promotion.id))).toEqual([]);
  });

  it("checks quiet hours before the holdout, so both groups are counted alike", async () => {
    const promotion = await nearbyPromotion();
    await db.update(campaigns).set({ holdoutPercent: 100 }).where(eq(campaigns.id, promotion.id));
    const { consumerId } = await member();
    expect(await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: NIGHT })).toEqual({
      status: "suppressed",
      reason: "quiet_hours",
    });
    expect(await db.select().from(messages).where(eq(messages.campaignId, promotion.id))).toEqual([]);
  });

  it("doesn't store skips for consent or the weekly cap either", async () => {
    const promotion = await nearbyPromotion();
    const { card, consumerId } = await member();
    await setMarketingOptIn(db, card.id, false, AFTERNOON);
    for (let i = 0; i < 2; i++) {
      expect(await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: AFTERNOON })).toEqual({
        status: "suppressed",
        reason: "opted_out",
      });
    }
    expect(await db.select().from(messages).where(eq(messages.campaignId, promotion.id))).toEqual([]);
  });

  it("lets a skipped walk-by try again later the same day", async () => {
    const promotion = await nearbyPromotion();
    const { card, consumerId } = await member();
    // 8am Tuesday in Vancouver: still inside the default 9pm–9am quiet hours.
    const EARLY = new Date("2026-12-01T16:00:00.000Z");
    expect(await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: EARLY })).toEqual({
      status: "suppressed",
      reason: "quiet_hours",
    });
    expect((await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: AFTERNOON })).status).toBe("sent");

    // Opting out after a skip reports the real reason, not "duplicate".
    const second = await nearbyPromotion();
    expect((await triggerNearbyPromotion(db, { campaignId: second.id, consumerId, now: EARLY })).status).toBe("suppressed");
    await setMarketingOptIn(db, card.id, false, AFTERNOON);
    expect(await triggerNearbyPromotion(db, { campaignId: second.id, consumerId, now: AFTERNOON })).toEqual({
      status: "suppressed",
      reason: "opted_out",
    });
  });

  it("respects the audience, consent and holdout", async () => {
    const forWaiting = await nearbyPromotion({ segment: "reward_waiting" });
    const { card, consumerId } = await member();
    expect(await triggerNearbyPromotion(db, { campaignId: forWaiting.id, consumerId, now: AFTERNOON })).toEqual({
      status: "suppressed",
      reason: "not_in_audience",
    });

    const everyone = await nearbyPromotion();
    await setMarketingOptIn(db, card.id, false, AFTERNOON);
    expect(await triggerNearbyPromotion(db, { campaignId: everyone.id, consumerId, now: AFTERNOON })).toEqual({
      status: "suppressed",
      reason: "opted_out",
    });

    const heldOut = await nearbyPromotion();
    await db.update(campaigns).set({ holdoutPercent: 100 }).where(eq(campaigns.id, heldOut.id));
    const { consumerId: second } = await member();
    expect(await triggerNearbyPromotion(db, { campaignId: heldOut.id, consumerId: second, now: AFTERNOON })).toEqual({
      status: "suppressed",
      reason: "holdout",
    });
  });

  it("answers ended for a paused promotion and not found for strangers", async () => {
    const promotion = await nearbyPromotion();
    const { consumerId } = await member();
    const { consumerId: stranger } = await member(other);
    expect(await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId: stranger, now: AFTERNOON })).toEqual({
      status: "not_found",
    });
    expect(await triggerNearbyPromotion(db, { campaignId: "cmp_missing", consumerId, now: AFTERNOON })).toEqual({
      status: "not_found",
    });

    await setAutomationActive(db, { businessId: business.id, campaignId: promotion.id, active: false, actor, now: AFTERNOON });
    expect(await triggerNearbyPromotion(db, { campaignId: promotion.id, consumerId, now: AFTERNOON })).toEqual({
      status: "suppressed",
      reason: "ended",
    });
  });
});
