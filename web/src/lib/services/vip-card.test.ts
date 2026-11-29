import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { businesses, cards, users } from "@/lib/db/schema";
import type { Business } from "@/lib/db/schema";
import { designForCard, starterVipDesign, vipCardAtAfterTap } from "@/lib/domain/vip-card";
import { HOUR_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { createBusiness, publishVipDesign } from "./businesses";
import { addStamps, joinProgram, loadProgramContext, registerDevice } from "./cards";
import { toCardView } from "./customer-view";

const actor: Actor = { type: "user", id: "usr_vip", name: "Test Owner" };
const T0 = new Date("2026-11-18T20:00:00.000Z");
const hours = (n: number) => new Date(T0.getTime() + n * HOUR_MS);

let db: Db;
let business: Business;

async function reload(): Promise<Business> {
  const [found] = await db.select().from(businesses).where(eq(businesses.id, business.id));
  return found;
}

async function vipMember() {
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  const { card } = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: T0 });
  await db.update(cards).set({ isVip: true }).where(eq(cards.id, card.id));
  return card;
}

async function tap(cardId: string, at: Date) {
  const result = await addStamps(db, { cardId, source: "tap", enforceCooldown: true, now: at });
  if (!result.ok) throw new Error(`tap refused: ${result.reason}`);
  return result;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_vip", email: "vip-owner@example.com", name: "Test Owner", passwordHash: "x" });
  business = await createBusiness(db, {
    ownerUserId: "usr_vip",
    name: "VIP Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, business.id));
  business = await reload();
});

describe("which design a card shows", () => {
  it("uses the VIP design only for a card switched to it, with the normal reward line", () => {
    const vipDesign = { ...starterVipDesign(business.design), rewardLine: "Something else" };
    const withVip = { design: business.design, vipDesign };
    expect(designForCard(withVip, { vipCardAt: null })).toBe(business.design);
    expect(designForCard({ design: business.design, vipDesign: null }, { vipCardAt: T0 })).toBe(business.design);
    expect(designForCard(withVip, { vipCardAt: T0 })).toMatchObject({
      backgroundColor: vipDesign.backgroundColor,
      rewardLine: business.design.rewardLine,
    });
  });

  it("starts, keeps and clears the switch at a tap", () => {
    const later = hours(5);
    expect(vipCardAtAfterTap({ isVip: true, vipCardAt: null }, true, later)).toEqual(later);
    expect(vipCardAtAfterTap({ isVip: true, vipCardAt: T0 }, true, later)).toEqual(T0);
    expect(vipCardAtAfterTap({ isVip: false, vipCardAt: T0 }, true, later)).toBeNull();
    expect(vipCardAtAfterTap({ isVip: true, vipCardAt: T0 }, false, later)).toBeNull();
  });
});

describe("the VIP card at a tap", () => {
  it("leaves a VIP's card alone while the business has no VIP card", async () => {
    const card = await vipMember();
    const result = await tap(card.id, hours(2));
    expect(result.card.vipCardAt).toBeNull();
    expect(result.becameVipCard).toBe(false);
  });

  it("switches a VIP's card at their next tap, and only says so once", async () => {
    const card = await vipMember();
    await publishVipDesign(db, business, starterVipDesign(business.design), actor, hours(1));
    business = await reload();

    // Turning the VIP card on doesn't change anyone's card by itself.
    const [before] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(before.vipCardAt).toBeNull();

    const first = await tap(card.id, hours(2));
    expect(first.becameVipCard).toBe(true);
    expect(first.card.vipCardAt).toEqual(hours(2));
    const ctx = await loadProgramContext(db, business.id);
    if (!ctx) throw new Error("missing context");
    const view = await toCardView(db, first.card, ctx, hours(2));
    expect(view.vip).toBe(true);
    expect(view.design.backgroundColor).toBe(business.vipDesign?.backgroundColor);

    const second = await tap(card.id, hours(4));
    expect(second.becameVipCard).toBe(false);
    expect(second.card.vipCardAt).toEqual(hours(2));
  });

  it("goes back to the normal card at the next tap after VIP status ends", async () => {
    const card = await vipMember();
    await tap(card.id, hours(2));
    await db.update(cards).set({ isVip: false }).where(eq(cards.id, card.id));
    const result = await tap(card.id, hours(4));
    expect(result.card.vipCardAt).toBeNull();
  });

  it("puts every card back on the normal design when the VIP card is turned off", async () => {
    const card = await vipMember();
    await tap(card.id, hours(2));
    await publishVipDesign(db, await reload(), null, actor, hours(3));
    business = await reload();
    expect(business.vipDesign).toBeNull();
    const [after] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(after.vipCardAt).toBeNull();
  });
});
