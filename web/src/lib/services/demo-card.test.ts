import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, cards, events, rewards, users, walletRegistrations } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { membership } from "./analytics";
import { createBusiness } from "./businesses";
import { addStamps, joinProgram, loadProgramContext, registerDevice } from "./cards";
import { listCustomers, segmentCounts } from "./customers";
import { discardDemoCard } from "./demo-card";

// A weekday at noon in Vancouver.
const T0 = new Date("2026-11-18T20:00:00.000Z");

let db: Db;
let cafe: { business: Business; program: Program };
let bakery: { business: Business; program: Program };

async function liveBusiness(name: string) {
  const created = await createBusiness(db, {
    ownerUserId: "usr_test",
    name,
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  const ctx = await loadProgramContext(db, created.id);
  if (!ctx) throw new Error("missing context");
  return ctx;
}

async function join(ctx: { business: Business; program: Program }, consumerId: string) {
  const joined = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: T0 });
  return joined.card;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_test", email: "owner@example.com", name: "Test Owner", passwordHash: "x" });
  cafe = await liveBusiness("Demo Café");
  bakery = await liveBusiness("Demo Bakery");
});

describe("discardDemoCard", () => {
  it("deletes this browser's card at this business so it leaves every count", async () => {
    // A real member who stays.
    const other = await registerDevice(db, { platform: "web" });
    await join(cafe, other.consumerId);

    const before = await segmentCounts(db, cafe.business, cafe.program, T0);
    const beforeMembership = await membership(db, cafe.business, T0);

    const browser = await registerDevice(db, { platform: "web" });
    const card = await join(cafe, browser.consumerId);
    const stamped = await addStamps(db, {
      cardId: card.id,
      source: "tap",
      enforceCooldown: false,
      now: new Date(T0.getTime() + 40 * MINUTE_MS),
    });
    expect(stamped.ok).toBe(true);
    await db.insert(rewards).values({
      id: newId("rwd"),
      cardId: card.id,
      businessId: cafe.business.id,
      title: "Free drink",
      source: "granted",
      earnedAt: T0,
    });
    await db.insert(walletRegistrations).values({
      id: newId("wrg"),
      deviceLibraryId: "device-1",
      passTypeId: "pass.test",
      serial: card.serial,
      pushToken: "push-1",
    });
    expect((await segmentCounts(db, cafe.business, cafe.program, T0)).all).toBe(before.all + 1);

    const deleted = await discardDemoCard(db, { businessId: cafe.business.id, deviceToken: browser.deviceToken });
    expect(deleted).toBe(true);

    expect(await db.select().from(cards).where(eq(cards.id, card.id))).toHaveLength(0);
    expect(await db.select().from(events).where(eq(events.cardId, card.id))).toHaveLength(0);
    expect(await db.select().from(rewards).where(eq(rewards.cardId, card.id))).toHaveLength(0);
    expect(await db.select().from(walletRegistrations).where(eq(walletRegistrations.serial, card.serial))).toHaveLength(0);

    // Gone from Customers, including the Removed segment, and from Analytics.
    const after = await segmentCounts(db, cafe.business, cafe.program, T0);
    expect(after).toEqual(before);
    const listed = await listCustomers(db, { business: cafe.business, program: cafe.program, segment: "all", now: T0 });
    expect(listed.rows.some((row) => row.id === card.id)).toBe(false);
    expect(await membership(db, cafe.business, T0)).toEqual(beforeMembership);
  });

  it("leaves the same browser's card at another business alone", async () => {
    const browser = await registerDevice(db, { platform: "web" });
    const here = await join(cafe, browser.consumerId);
    const elsewhere = await join(bakery, browser.consumerId);

    expect(await discardDemoCard(db, { businessId: cafe.business.id, deviceToken: browser.deviceToken })).toBe(true);
    expect(await db.select().from(cards).where(eq(cards.id, here.id))).toHaveLength(0);
    expect(await db.select().from(cards).where(eq(cards.id, elsewhere.id))).toHaveLength(1);
  });

  it("deletes nothing when this browser has no card at the caller's business", async () => {
    const browser = await registerDevice(db, { platform: "web" });
    const elsewhere = await join(bakery, browser.consumerId);

    expect(await discardDemoCard(db, { businessId: cafe.business.id, deviceToken: browser.deviceToken })).toBe(false);
    expect(await db.select().from(cards).where(eq(cards.id, elsewhere.id))).toHaveLength(1);
  });

  it("does nothing without a known device token", async () => {
    const before = await db.$count(cards);
    expect(await discardDemoCard(db, { businessId: cafe.business.id, deviceToken: null })).toBe(false);
    expect(await discardDemoCard(db, { businessId: cafe.business.id, deviceToken: "ldt_unknown" })).toBe(false);
    expect(await db.$count(cards)).toBe(before);
  });
});
