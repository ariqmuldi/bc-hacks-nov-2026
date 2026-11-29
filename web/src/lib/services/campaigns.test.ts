import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { auditLog, businesses, campaigns, cards, messages, users } from "@/lib/db/schema";
import type { Business, Card, Program } from "@/lib/db/schema";
import { createTestDb } from "@/test/db";
import { createBusiness } from "./businesses";
import {
  campaignMessages,
  cancelBroadcast,
  cleanCampaignSettings,
  createAutomation,
  createBroadcast,
  endAutomation,
  estimateAudience,
  promoteVariant,
  sendBroadcastNow,
  setAutomationActive,
  skipReasonLabel,
  tallyAudience,
  updateCampaignSettings,
} from "./campaigns";
import { runAutomations } from "./automations";
import { addStamps, joinProgram, loadProgramContext, registerDevice, setMarketingOptIn } from "./cards";
import { normalizeTags, sendDirectMessage, setCardBlocked, updateCardNotes } from "./customer-actions";

const actor: Actor = { type: "user", id: "usr_campaigns", name: "Campaign Owner" };
// Noon and 11pm in Vancouver on a weekday.
const NOON = new Date("2026-11-18T20:00:00.000Z");
const NIGHT = new Date("2026-11-19T07:00:00.000Z");
const minutes = (n: number) => new Date(NOON.getTime() + n * 60_000);

let db: Db;
let business: Business;
let program: Program;
let other: Business;
let members: Card[];

async function join(target: Business, at: Date): Promise<Card> {
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const ctx = await loadProgramContext(db, target.id);
  if (!ctx) throw new Error("missing context");
  const joined = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: at });
  return joined.card;
}

async function newBusiness(name: string): Promise<{ business: Business; program: Program }> {
  const created = await createBusiness(db, {
    ownerUserId: "usr_campaigns",
    name,
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: NOON,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  const ctx = await loadProgramContext(db, created.id);
  if (!ctx) throw new Error("missing context");
  return ctx;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_campaigns", email: "campaigns@example.com", name: "Campaign Owner", passwordHash: "x" });
  ({ business, program } = await newBusiness("Campaign Café"));
  ({ business: other } = await newBusiness("Other Café"));
  members = [];
  for (let i = 0; i < 6; i++) members.push(await join(business, minutes(-600 - i)));
});

async function automation(templateKey: string) {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, templateKey)));
  return campaign;
}

describe("automations", () => {
  it("switches on and off, and only for the owning business", async () => {
    const winBack = await automation("win_back");
    expect(winBack.status).toBe("paused");
    await db.update(campaigns).set({ pausedReason: "Paused automatically" }).where(eq(campaigns.id, winBack.id));

    const on = await setAutomationActive(db, { businessId: business.id, campaignId: winBack.id, active: true, actor, now: NOON });
    expect(on?.status).toBe("active");
    expect(on?.pausedReason).toBeNull();

    const stranger = await setAutomationActive(db, { businessId: other.id, campaignId: winBack.id, active: false, actor, now: NOON });
    expect(stranger).toBeNull();
    expect((await automation("win_back")).status).toBe("active");

    const off = await setAutomationActive(db, { businessId: business.id, campaignId: winBack.id, active: false, actor, now: NOON });
    expect(off?.status).toBe("paused");
    const log = await db.select().from(auditLog).where(eq(auditLog.targetId, winBack.id));
    expect(log.map((entry) => entry.action)).toEqual(expect.arrayContaining(["campaign.activate", "campaign.pause"]));
  });

  it("cleans settings and never gives a card update a holdout", async () => {
    const welcome = await automation("welcome");
    const saved = await updateCampaignSettings(db, {
      businessId: business.id,
      campaignId: welcome.id,
      settings: {
        variants: [
          { id: "a", body: "  Welcome aboard, {first_name}!  ", weight: 3 },
          { id: "b", body: "   ", weight: 1 },
        ],
        offerTemplate: null,
        holdoutPercent: 25,
        priority: 400,
        cooldownDays: -3,
        weeklyBudgetCents: null,
      },
      actor,
      now: NOON,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.campaign.variants).toEqual([{ id: "a", body: "Welcome aboard, {first_name}!", weight: 3 }]);
    expect(saved.campaign.holdoutPercent).toBe(0);
    expect(saved.campaign.priority).toBe(100);
    expect(saved.campaign.cooldownDays).toBe(0);

    const empty = await updateCampaignSettings(db, {
      businessId: business.id,
      campaignId: welcome.id,
      settings: { variants: [{ id: "a", body: " ", weight: 1 }], offerTemplate: null, holdoutPercent: 0, priority: 50, cooldownDays: 0, weeklyBudgetCents: null },
      actor,
      now: NOON,
    });
    expect(empty).toEqual({ ok: false, reason: "no_message" });
  });

  it("gives the winning wording all the weight", async () => {
    const winBack = await automation("win_back");
    await updateCampaignSettings(db, {
      businessId: business.id,
      campaignId: winBack.id,
      settings: {
        variants: [
          { id: "a", body: "We miss you!", weight: 50 },
          { id: "b", body: "Come back this week.", weight: 50 },
        ],
        offerTemplate: winBack.offerTemplate,
        holdoutPercent: 80,
        priority: 70,
        cooldownDays: 30,
        weeklyBudgetCents: 5000,
      },
      actor,
      now: NOON,
    });
    const promoted = await promoteVariant(db, { businessId: business.id, campaignId: winBack.id, variantId: "b", actor, now: NOON });
    expect(promoted?.variants.map((variant) => variant.weight)).toEqual([0, 1]);
    // Marketing holdouts are capped at 50%.
    expect(promoted?.holdoutPercent).toBe(50);
    expect(promoted?.weeklyBudgetCents).toBe(5000);
    expect(await promoteVariant(db, { businessId: business.id, campaignId: winBack.id, variantId: "z", actor, now: NOON })).toBeNull();
  });
});

describe("cleanCampaignSettings", () => {
  it("keeps at most four variants and makes sure one can send", () => {
    const cleaned = cleanCampaignSettings(
      {
        variants: ["one", "two", "three", "four", "five"].map((body) => ({ id: "", body, weight: 0 })),
        offerTemplate: { kind: "bonus_stamps", title: "  Bonus  ", description: "", value: 500, validDays: 400 },
        holdoutPercent: 10,
        priority: 50,
        cooldownDays: 7,
        weeklyBudgetCents: -5,
      },
      "marketing",
    );
    expect(cleaned.variants.map((variant) => variant.id)).toEqual(["a", "b", "c", "d"]);
    expect(cleaned.variants[0].weight).toBe(1);
    expect(cleaned.offerTemplate).toMatchObject({ title: "Bonus", value: 100, validDays: 90 });
    expect(cleaned.weeklyBudgetCents).toBe(0);
  });
});

describe("audience estimate", () => {
  it("tallies who would actually be considered", () => {
    const sent = new Map([["c", 2]]);
    const estimate = tallyAudience(
      "all",
      [
        { id: "a", marketingOptIn: true, blocked: false, removed: false },
        { id: "b", marketingOptIn: false, blocked: false, removed: false },
        { id: "c", marketingOptIn: true, blocked: false, removed: false },
        { id: "d", marketingOptIn: true, blocked: true, removed: false },
      ],
      sent,
      2,
    );
    expect(estimate).toEqual({ segment: "all", total: 4, optedOut: 1, overCap: 1, blocked: 1, reachable: 1 });
  });

  it("reads the same numbers from the database", async () => {
    await setMarketingOptIn(db, members[5].id, false, NOON);
    const estimate = await estimateAudience(db, business, program, "all", NOON);
    expect(estimate.total).toBe(6);
    expect(estimate.optedOut).toBe(1);
    expect(estimate.reachable).toBe(5);
  });
});

describe("broadcasts", () => {
  it("sends a draft once, to opted-in members only", async () => {
    const created = await createBroadcast(db, {
      business,
      broadcast: {
        name: "Pumpkin spice",
        segment: "all",
        variants: [{ id: "a", body: "Pumpkin spice is back at {business}.", weight: 1 }],
        offerTemplate: null,
        holdoutPercent: 0,
        scheduledFor: null,
      },
      actor,
      now: NOON,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.campaign.status).toBe("draft");

    const stranger = await sendBroadcastNow(db, { businessId: other.id, campaignId: created.campaign.id, actor, now: NOON });
    expect(stranger).toEqual({ ok: false, reason: "not_found" });

    const sent = await sendBroadcastNow(db, { businessId: business.id, campaignId: created.campaign.id, actor, now: NOON });
    expect(sent).toEqual({ ok: true, summary: { sent: 5, queued: 0, holdout: 0, skipped: 1 } });
    const again = await sendBroadcastNow(db, { businessId: business.id, campaignId: created.campaign.id, actor, now: minutes(1) });
    expect(again).toEqual({ ok: false, reason: "already_sent" });

    const log = await campaignMessages(db, business.id, created.campaign.id);
    expect(log).toHaveLength(6);
    expect(log.filter((row) => row.status === "sent").every((row) => row.body === "Pumpkin spice is back at Campaign Café.")).toBe(true);
    const skipped = log.find((row) => row.status === "skipped");
    expect(skipped?.skipReason).toBe("opted_out");
    expect(skipReasonLabel(skipped?.skipReason ?? null)).toBe("They turned off promotions");
    expect(await campaignMessages(db, other.id, created.campaign.id)).toHaveLength(0);
    // A sent broadcast can no longer be edited or cancelled.
    expect(await cancelBroadcast(db, { businessId: business.id, campaignId: created.campaign.id, actor, now: minutes(2) })).toBe(false);
  });

  it("holds messages during quiet hours and cancels scheduled broadcasts", async () => {
    const night = await createBroadcast(db, {
      business,
      broadcast: {
        name: "Late idea",
        segment: "all",
        variants: [{ id: "a", body: "Open late tonight.", weight: 1 }],
        offerTemplate: null,
        holdoutPercent: 0,
        scheduledFor: null,
      },
      actor,
      now: NIGHT,
    });
    if (!night.ok) throw new Error("not created");
    const result = await sendBroadcastNow(db, { businessId: business.id, campaignId: night.campaign.id, actor, now: NIGHT });
    expect(result.ok && result.summary.sent).toBe(0);
    expect(result.ok && result.summary.queued).toBe(5);
    const queued = await db.select().from(messages).where(and(eq(messages.campaignId, night.campaign.id), eq(messages.status, "queued")));
    // 9am Vancouver time the same morning.
    expect(queued[0].scheduledFor?.toISOString()).toBe("2026-11-19T17:00:00.000Z");

    const scheduled = await createBroadcast(db, {
      business,
      broadcast: {
        name: "Winter menu",
        segment: "regular",
        variants: [
          { id: "a", body: "Winter menu lands Monday.", weight: 1 },
          { id: "b", body: "New winter drinks from Monday.", weight: 1 },
        ],
        offerTemplate: { kind: "double_stamps", title: "Double stamps", description: "2 stamps on Monday.", value: 0, validDays: 3 },
        holdoutPercent: 10,
        scheduledFor: new Date(NIGHT.getTime() + 3 * 86_400_000),
      },
      actor,
      now: NIGHT,
    });
    if (!scheduled.ok) throw new Error("not created");
    expect(scheduled.campaign.status).toBe("scheduled");
    expect(scheduled.campaign.variants).toHaveLength(2);
    expect(await cancelBroadcast(db, { businessId: other.id, campaignId: scheduled.campaign.id, actor, now: NIGHT })).toBe(false);
    expect(await cancelBroadcast(db, { businessId: business.id, campaignId: scheduled.campaign.id, actor, now: NIGHT })).toBe(true);
    const [after] = await db.select().from(campaigns).where(eq(campaigns.id, scheduled.campaign.id));
    expect(after.status).toBe("archived");
  });

  it("refuses a broadcast with no message", async () => {
    const result = await createBroadcast(db, {
      business,
      broadcast: { name: "Empty", segment: "all", variants: [{ id: "a", body: "  ", weight: 1 }], offerTemplate: null, holdoutPercent: 0, scheduledFor: null },
      actor,
      now: NOON,
    });
    expect(result).toEqual({ ok: false, reason: "no_message" });
  });
});

describe("one customer at a time", () => {
  it("sends through the same weekly limit, consent and quiet hours as campaigns", async () => {
    const card = await join(business, minutes(-30));
    const send = (body: string, now: Date, cardId = card.id, from = business) =>
      sendDirectMessage(db, { business: from, program, cardId, body, actor, now });

    const first = await send("Thanks for the review, {first_name}!", minutes(10));
    expect(first.status).toBe("sent");
    if (first.status === "sent") expect(first.message.body).toBe("Thanks for the review, there!");
    const [afterFirst] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(afterFirst.currentMessage).toBe("Thanks for the review, there!");

    expect((await send("Second note", minutes(20))).status).toBe("sent");
    expect(await send("Third note", minutes(30))).toEqual({ status: "skipped", reason: "frequency_cap" });

    const quiet = await join(business, minutes(-20));
    const held = await send("Late note", NIGHT, quiet.id);
    expect(held.status).toBe("queued");
    if (held.status === "queued") expect(held.until.toISOString()).toBe("2026-11-19T17:00:00.000Z");

    await setMarketingOptIn(db, quiet.id, false, minutes(40));
    expect(await send("Promo", minutes(50), quiet.id)).toEqual({ status: "skipped", reason: "opted_out" });
    expect(await send("Not yours", minutes(50), card.id, other)).toEqual({ status: "not_found" });
  });

  it("blocks and unblocks a card, with a reason in the audit log", async () => {
    const card = await join(business, minutes(-10));
    expect(await setCardBlocked(db, { businessId: other.id, cardId: card.id, blocked: true, reason: "Not mine", actor, now: NOON })).toEqual({ ok: false });
    expect(await setCardBlocked(db, { businessId: business.id, cardId: card.id, blocked: true, reason: "Copied tap link", actor, now: NOON })).toEqual({ ok: true });

    const stamp = await addStamps(db, { cardId: card.id, source: "staff", enforceCooldown: false, now: minutes(60) });
    expect(stamp).toMatchObject({ ok: false, reason: "blocked" });
    expect(await sendDirectMessage(db, { business, program, cardId: card.id, body: "Hello there", actor, now: minutes(61) })).toEqual({
      status: "skipped",
      reason: "blocked",
    });

    await setCardBlocked(db, { businessId: business.id, cardId: card.id, blocked: false, reason: "Sorted out", actor, now: minutes(62) });
    const after = await addStamps(db, { cardId: card.id, source: "staff", enforceCooldown: false, now: minutes(63) });
    expect(after.ok).toBe(true);
    const log = await db.select().from(auditLog).where(and(eq(auditLog.targetId, card.id), eq(auditLog.action, "card.block")));
    expect(log[0].summary).toBe("Blocked a card: Copied tap link");
  });

  it("saves notes and tidy tags", async () => {
    expect(normalizeTags(" Staff, oat milk ,STAFF,, regular\nvip ")).toEqual(["staff", "oat milk", "regular", "vip"]);
    const card = members[0];
    expect(await updateCardNotes(db, { businessId: other.id, cardId: card.id, notes: "x", tags: [], now: NOON })).toEqual({ ok: false });
    await updateCardNotes(db, { businessId: business.id, cardId: card.id, notes: "  Likes a window seat.  ", tags: ["staff"], now: NOON });
    const [saved] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(saved.notes).toBe("Likes a window seat.");
    expect(saved.tags).toEqual(["staff"]);
  });
});

describe("promotions the owner builds", () => {
  it("runs a weekly promotion on its days and hours, and ends it for good", async () => {
    const { business: shop } = await newBusiness("Weekly Café");
    const regulars = [await join(shop, minutes(-900)), await join(shop, minutes(-901))];
    const base = {
      name: "Wednesday lunch",
      segment: "all" as const,
      variants: [{ id: "a", body: "Double stamps until 1 today.", weight: 1 }],
      offerTemplate: null,
      holdoutPercent: 0,
      priority: 40,
      cooldownDays: 1,
      active: true,
    };

    const cardUpdate = await createAutomation(db, { business: shop, automation: { ...base, trigger: { type: "joined" } }, actor, now: NOON });
    expect(cardUpdate).toEqual({ ok: false, reason: "bad_trigger" });

    // NOON is a Wednesday (3) at 12:00 in Vancouver.
    const created = await createAutomation(db, {
      business: shop,
      automation: { ...base, trigger: { type: "time_window", weekdays: [3], startHour: 12, endHour: 13 } },
      actor,
      now: NOON,
    });
    if (!created.ok) throw new Error("not created");
    expect(created.campaign).toMatchObject({ status: "active", templateKey: null, messageKind: "marketing", cooldownDays: 1 });

    await runAutomations(db, NOON);
    const sent = await db.select().from(messages).where(eq(messages.campaignId, created.campaign.id));
    expect(sent.map((message) => message.cardId).sort()).toEqual(regulars.map((card) => card.id).sort());

    const starter = await automation("win_back");
    expect(await endAutomation(db, { businessId: business.id, campaignId: starter.id, actor, now: NOON })).toBe(false);
    expect(await endAutomation(db, { businessId: other.id, campaignId: created.campaign.id, actor, now: NOON })).toBe(false);
    expect(await endAutomation(db, { businessId: shop.id, campaignId: created.campaign.id, actor, now: NOON })).toBe(true);
    const revived = await setAutomationActive(db, { businessId: shop.id, campaignId: created.campaign.id, active: true, actor, now: NOON });
    expect(revived).toBeNull();
  });
});

describe("nearby promotions in the message log", () => {
  it("never lists who got a nearby promotion, while other campaigns still list their messages", async () => {
    const { business: shop } = await newBusiness("Spot Café");
    const walker = await join(shop, minutes(-300));
    const nearby = await createAutomation(db, {
      business: shop,
      automation: {
        name: "Library rush",
        segment: "all",
        trigger: {
          type: "nearby",
          spots: [{ id: "s1", label: "Library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200 }],
          activeHours: null,
        },
        variants: [{ id: "a", body: "Studying late? Come by {business}.", weight: 1 }],
        offerTemplate: null,
        holdoutPercent: 0,
        priority: 65,
        cooldownDays: 1,
        active: true,
      },
      actor,
      now: NOON,
    });
    if (!nearby.ok) throw new Error(nearby.reason);
    // Sent nearby alerts are written straight in, so this test doesn't depend on how they fire.
    await db.insert(messages).values({
      id: "msg_nearby_log",
      businessId: shop.id,
      cardId: walker.id,
      campaignId: nearby.campaign.id,
      kind: "marketing",
      body: "Studying late? Come by Spot Café.",
      status: "sent",
      sentAt: NOON,
      createdAt: NOON,
    });
    expect(await campaignMessages(db, shop.id, nearby.campaign.id)).toEqual([]);

    const broadcast = await createBroadcast(db, {
      business: shop,
      broadcast: {
        name: "Soup season",
        segment: "all",
        variants: [{ id: "a", body: "Soup is back.", weight: 1 }],
        offerTemplate: null,
        holdoutPercent: 0,
        scheduledFor: null,
      },
      actor,
      now: NOON,
    });
    if (!broadcast.ok) throw new Error(broadcast.reason);
    await sendBroadcastNow(db, { businessId: shop.id, campaignId: broadcast.campaign.id, actor, now: minutes(1) });
    const log = await campaignMessages(db, shop.id, broadcast.campaign.id);
    expect(log.map((row) => row.cardId)).toEqual([walker.id]);
  });
});
