import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { businesses, cardOffers, messages, offers, users } from "@/lib/db/schema";
import type { Business, Campaign, Card, Program } from "@/lib/db/schema";
import { createTestDb } from "@/test/db";
import { createBusiness } from "./businesses";
import { createAutomation } from "./campaigns";
import { joinProgram, loadProgramContext, registerDevice } from "./cards";
import { getCustomerProfile } from "./customers";

const actor: Actor = { type: "user", id: "usr_customers", name: "Customer Owner" };
// Wednesday 2026-11-18, noon in Vancouver.
const NOON = new Date("2026-11-18T20:00:00.000Z");
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

let db: Db;
let business: Business;
let program: Program;
let card: Card;

async function promotion(name: string, nearby: boolean): Promise<Campaign> {
  const created = await createAutomation(db, {
    business,
    automation: {
      name,
      segment: "all",
      trigger: nearby
        ? {
            type: "nearby",
            spots: [{ id: "s1", label: "Library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200 }],
            activeHours: null,
          }
        : { type: "time_window", weekdays: [3], startHour: 12, endHour: 13 },
      variants: [{ id: "a", body: `${name} at {business}.`, weight: 1 }],
      offerTemplate: null,
      holdoutPercent: 0,
      priority: 50,
      cooldownDays: 1,
      active: true,
    },
    actor,
    now: NOON,
  });
  if (!created.ok) throw new Error(created.reason);
  return created.campaign;
}

/** A sent message written straight in, so this test doesn't depend on how promotions fire. */
async function sentMessage(id: string, campaignId: string | null, at: Date): Promise<void> {
  await db.insert(messages).values({
    id,
    businessId: business.id,
    cardId: card.id,
    campaignId,
    kind: campaignId ? "marketing" : "transactional",
    body: `Message ${id}`,
    status: "sent",
    sentAt: at,
    createdAt: at,
  });
}

/** An offer from this campaign, attached to the card at `at` and good for three days. */
async function attachedOffer(id: string, campaignId: string, at: Date): Promise<void> {
  await db.insert(offers).values({
    id: `off_${id}`,
    businessId: business.id,
    campaignId,
    title: `Offer ${id}`,
    kind: "free_item",
    scope: "targeted",
    createdAt: at,
  });
  await db.insert(cardOffers).values({
    id: `cof_${id}`,
    cardId: card.id,
    offerId: `off_${id}`,
    businessId: business.id,
    assignedAt: at,
    expiresAt: new Date(at.getTime() + 3 * DAY_MS),
  });
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_customers", email: "customers@example.com", name: "Customer Owner", passwordHash: "x" });
  const created = await createBusiness(db, {
    ownerUserId: "usr_customers",
    name: "Profile Café",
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
  ({ business, program } = ctx);
  const { consumerId } = await registerDevice(db, { platform: "ios" });
  const joined = await joinProgram(db, {
    ctx,
    consumerId,
    source: "app",
    isVisit: true,
    marketingOptIn: true,
    now: new Date(NOON.getTime() - 2 * DAY_MS),
  });
  card = joined.card;
});

describe("getCustomerProfile", () => {
  it("leaves out nearby promotions, so the profile never shows when someone was near a spot", async () => {
    const weekly = await promotion("Lunch hour", false);
    const nearby = await promotion("Library rush", true);
    await sentMessage("msg_weekly", weekly.id, new Date(NOON.getTime() - 3 * HOUR_MS));
    await sentMessage("msg_nearby", nearby.id, new Date(NOON.getTime() - 2 * HOUR_MS));
    await sentMessage("msg_direct", null, new Date(NOON.getTime() - HOUR_MS));
    await attachedOffer("weekly", weekly.id, new Date(NOON.getTime() - 3 * HOUR_MS));
    await attachedOffer("nearby", nearby.id, new Date(NOON.getTime() - 2 * HOUR_MS));

    const profile = await getCustomerProfile(db, business, program, card.id, NOON);
    if (!profile) throw new Error("missing profile");
    const ids = profile.messages.map((message) => message.id);
    expect(ids).toContain("msg_weekly");
    expect(ids).toContain("msg_direct");
    expect(ids).not.toContain("msg_nearby");
    expect(profile.activeOffers.map((offer) => offer.title)).toEqual(["Offer weekly"]);
  });
});
