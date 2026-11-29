import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, campaigns, cardOffers, cards, messages, users } from "@/lib/db/schema";
import type { Business, Card, Program } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { DAY_MS, HOUR_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import {
  activateRecommendedCampaigns,
  checkCampaignHealth,
  ensureCampaignTemplates,
  flushQueuedMessages,
  runAutomations,
  sendBroadcast,
} from "./automations";
import { createBusiness } from "./businesses";
import { addStamps, joinProgram, loadProgramContext, markCardRemoved, registerDevice, setMarketingOptIn } from "./cards";

// Noon in Vancouver on a Wednesday.
const T0 = new Date("2026-11-18T20:00:00.000Z");
const days = (n: number) => new Date(T0.getTime() + n * DAY_MS);

let db: Db;
let business: Business;
let program: Program;

async function member(at: Date): Promise<Card> {
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  const joined = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: at });
  return joined.card;
}

async function broadcast(body: string, holdoutPercent = 0): Promise<string> {
  const id = newId("cmp");
  await db.insert(campaigns).values({
    id,
    businessId: business.id,
    kind: "broadcast",
    name: body.slice(0, 20),
    status: "draft",
    messageKind: "marketing",
    trigger: { type: "manual" },
    audience: { segment: "all" },
    variants: [{ id: "a", body, weight: 1 }],
    holdoutPercent,
    cooldownDays: 0,
  });
  return id;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_a", email: "auto@example.com", name: "Owner", passwordHash: "x" });
  const created = await createBusiness(db, {
    ownerUserId: "usr_a",
    name: "Automation Café",
    category: "coffee",
    address: "",
    city: "",
    latitude: null,
    longitude: null,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  const ctx = await loadProgramContext(db, created.id);
  if (!ctx) throw new Error("missing context");
  business = ctx.business;
  program = ctx.program;
});

describe("broadcasts", () => {
  it("reaches members who opted in, skips the rest, and shows on the card", async () => {
    const yes = await member(T0);
    const no = await member(T0);
    const gone = await member(T0);
    await setMarketingOptIn(db, no.id, false, T0);
    await markCardRemoved(db, gone.id, T0);

    const id = await broadcast("Pumpkin spice is back for {first_name}.");
    const summary = await sendBroadcast(db, id, days(1));
    // Removed cards aren't in the audience at all; the opted-out member is recorded as skipped.
    expect(summary).toEqual({ sent: 1, queued: 0, holdout: 0, skipped: 1 });

    const [updated] = await db.select().from(cards).where(eq(cards.id, yes.id));
    expect(updated.currentMessage).toBe("Pumpkin spice is back for there.");
    const [skipped] = await db.select().from(messages).where(and(eq(messages.cardId, no.id), eq(messages.campaignId, id)));
    expect(skipped).toMatchObject({ status: "skipped", skipReason: "opted_out" });
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.id, id));
    expect(campaign.status).toBe("sent");

    // Sending the same broadcast again can't message anyone twice.
    expect((await sendBroadcast(db, id, days(1))).sent).toBe(0);
  });

  it("stops at the weekly cap", async () => {
    const card = await member(days(2));
    const results = [];
    for (let i = 0; i < 3; i++) {
      const id = await broadcast(`Message number ${i + 1}`);
      await sendBroadcast(db, id, new Date(days(3).getTime() + i * HOUR_MS));
      const [row] = await db.select().from(messages).where(and(eq(messages.cardId, card.id), eq(messages.campaignId, id)));
      results.push(row.status === "sent" ? "sent" : row.skipReason);
    }
    expect(results).toEqual(["sent", "sent", "frequency_cap"]);
  });

  it("queues during quiet hours and delivers after 9am", async () => {
    const card = await member(days(10));
    const id = await broadcast("Late night idea");
    const night = new Date("2026-11-29T08:00:00.000Z"); // midnight in Vancouver
    const summary = await sendBroadcast(db, id, night);
    expect(summary.queued).toBeGreaterThan(0);
    const [queued] = await db.select().from(messages).where(and(eq(messages.cardId, card.id), eq(messages.campaignId, id)));
    expect(queued.status).toBe("queued");
    expect(queued.scheduledFor?.toISOString()).toBe("2026-11-29T17:00:00.000Z");

    expect(await flushQueuedMessages(db, new Date("2026-11-29T16:59:00.000Z"))).toBe(0);
    expect(await flushQueuedMessages(db, new Date("2026-11-29T17:01:00.000Z"))).toBeGreaterThan(0);
    const [sent] = await db.select().from(messages).where(eq(messages.id, queued.id));
    expect(sent.status).toBe("sent");
  });
});

describe("automations", () => {
  it("sends win-back once per lapse, attaches the offer, and applies it on the return visit", async () => {
    await ensureCampaignTemplates(db, business, "none");
    await activateRecommendedCampaigns(db, business.id, T0);
    await db
      .update(campaigns)
      .set({ holdoutPercent: 0 })
      .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, "win_back")));

    const joinedAt = new Date("2026-12-01T20:00:00.000Z");
    const card = await member(joinedAt);
    const atRisk = new Date(joinedAt.getTime() + 15 * DAY_MS);
    await runAutomations(db, atRisk);
    const [winBack] = await db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, "win_back")));
    const sent = await db.select().from(messages).where(and(eq(messages.cardId, card.id), eq(messages.campaignId, winBack.id)));
    expect(sent).toHaveLength(1);
    expect(sent[0].status).toBe("sent");
    expect(sent[0].body).toContain("Double stamps");

    // Running again an hour later must not send it twice.
    await runAutomations(db, new Date(atRisk.getTime() + HOUR_MS));
    expect(
      await db.select().from(messages).where(and(eq(messages.cardId, card.id), eq(messages.campaignId, winBack.id))),
    ).toHaveLength(1);

    const offersForCard = await db.select().from(cardOffers).where(eq(cardOffers.cardId, card.id));
    expect(offersForCard).toHaveLength(1);

    const back = await addStamps(db, {
      cardId: card.id,
      source: "tap",
      enforceCooldown: true,
      now: new Date(atRisk.getTime() + 2 * DAY_MS),
    });
    expect(back.ok && back.earned).toBe(2);
    expect(back.ok && back.offerApplied?.title).toBe("Double stamps");
    const [credited] = await db.select().from(messages).where(eq(messages.id, sent[0].id));
    expect(credited.convertedAt).not.toBeNull();
    expect(program.stampsRequired).toBe(10);
  });

  it("pauses a campaign when too many recipients remove their card right after it", async () => {
    const id = await broadcast("Too pushy");
    await db.update(campaigns).set({ status: "active" }).where(eq(campaigns.id, id));
    const sentAt = new Date("2027-01-10T20:00:00.000Z");
    const people: Card[] = [];
    for (let i = 0; i < 20; i++) people.push(await member(new Date(sentAt.getTime() - DAY_MS)));
    await db.insert(messages).values(
      people.map((card) => ({
        id: newId("msg"),
        businessId: business.id,
        cardId: card.id,
        campaignId: id,
        kind: "marketing" as const,
        body: "Too pushy",
        status: "sent" as const,
        sentAt,
        createdAt: sentAt,
      })),
    );
    // One removal in twenty is 5%, above the 2% threshold.
    await markCardRemoved(db, people[0].id, new Date(sentAt.getTime() + 3 * HOUR_MS));
    const paused = await checkCampaignHealth(db, new Date(sentAt.getTime() + DAY_MS));
    expect(paused).toContain(id);
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.id, id));
    expect(campaign.status).toBe("paused");
    expect(campaign.pausedReason).toContain("1 of 20");
  });
});
