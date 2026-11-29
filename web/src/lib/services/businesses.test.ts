import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { businesses, cards, users } from "@/lib/db/schema";
import type { Business, Card, Program } from "@/lib/db/schema";
import { DEFAULT_HOURS, defaultRewardLine } from "@/lib/domain/defaults";
import { MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { createBusiness, updateBusinessProfile, updateProgram, updateSettings } from "./businesses";
import type { ProfileInput, ProgramInput } from "./businesses";
import { joinProgram, loadProgramContext, registerDevice } from "./cards";

const actor: Actor = { type: "user", id: "usr_test", name: "Test Owner" };
const BASE_URL = "https://loop.test";
const T0 = new Date("2026-11-18T20:00:00.000Z");
let clock = 0;
/** A moment later than every earlier call, so each save's refresh is visible. */
const later = () => new Date(T0.getTime() + ++clock * MINUTE_MS);

let db: Db;
let business: Business;
let program: Program;
let card: Card;

async function reload(): Promise<{ business: Business; program: Program; card: Card }> {
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  const [row] = await db.select().from(cards).where(eq(cards.id, card.id));
  business = ctx.business;
  program = ctx.program;
  card = row;
  return { business, program, card };
}

function profileOf(b: Business): ProfileInput {
  return {
    name: b.name,
    category: b.category,
    tagline: b.tagline,
    description: b.description,
    address: b.address,
    city: b.city,
    latitude: b.latitude,
    longitude: b.longitude,
    phone: b.phone,
    website: b.website,
    hours: b.hours ?? DEFAULT_HOURS,
    avgOrderValueCents: b.avgOrderValueCents,
  };
}

function rulesOf(p: Program): ProgramInput {
  return {
    name: p.name,
    stampsRequired: p.stampsRequired,
    stampsPerVisit: p.stampsPerVisit,
    rewardTitle: p.rewardTitle,
    rewardDescription: p.rewardDescription,
    rewardValueCents: p.rewardValueCents,
    rewardCostCents: p.rewardCostCents,
    welcomeStamps: p.welcomeStamps,
    cooldownMinutes: p.cooldownMinutes,
    dailyMaxStamps: p.dailyMaxStamps,
    rewardExpiryDays: p.rewardExpiryDays,
    terms: p.terms,
    referralsEnabled: p.referralsEnabled,
    referralFriendStamps: p.referralFriendStamps,
    referralReferrerStamps: p.referralReferrerStamps,
  };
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
  const { consumerId } = await registerDevice(db, { platform: "web" });
  // Not installed in Apple Wallet, so refreshes only bump passUpdatedAt and push nothing.
  const joined = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: T0 });
  card = joined.card;
  await reload();
});

describe("business profile saves", () => {
  it("refreshes passes when a detail printed on the pass changes, without touching the message", async () => {
    const before = await reload();
    expect(before.card.currentMessage).not.toBeNull();
    for (const patch of [
      { phone: "+1 604 555 0100" },
      { address: "2 Other Street" },
      { city: "Burnaby, BC" },
      { latitude: 49.3, longitude: -123.1 },
    ] satisfies Partial<ProfileInput>[]) {
      const now = later();
      await updateBusinessProfile(db, business, { ...profileOf(business), ...patch }, actor, now, BASE_URL);
      const after = await reload();
      expect(after.card.passUpdatedAt, Object.keys(patch)[0]).toEqual(now);
      expect(after.card.currentMessage).toBe(before.card.currentMessage);
      expect(after.card.currentMessageAt).toEqual(before.card.currentMessageAt);
    }
  });

  it("doesn't refresh passes for details that aren't on the pass", async () => {
    const { card: before } = await reload();
    await updateBusinessProfile(
      db,
      business,
      { ...profileOf(business), tagline: "Best beans in town", website: "https://cafe.test", avgOrderValueCents: 900 },
      actor,
      later(),
      BASE_URL,
    );
    const { business: saved, card: after } = await reload();
    expect(saved.website).toBe("https://cafe.test");
    expect(after.passUpdatedAt).toEqual(before.passUpdatedAt);
  });

  it("doesn't refresh when the only name change is surrounding whitespace", async () => {
    const { card: before } = await reload();
    await updateBusinessProfile(db, business, { ...profileOf(business), name: `  ${business.name}  ` }, actor, later(), BASE_URL);
    expect((await reload()).card.passUpdatedAt).toEqual(before.passUpdatedAt);
  });
});

describe("messaging settings saves", () => {
  it("refreshes passes when Powered by Loop is toggled, and not for other limits", async () => {
    const { card: before } = await reload();
    await updateSettings(db, business, { ...business.settings, marketingCapPerWeek: 1 }, actor, later(), BASE_URL);
    expect((await reload()).card.passUpdatedAt).toEqual(before.passUpdatedAt);

    const now = later();
    await updateSettings(db, business, { ...business.settings, showPoweredBy: !business.settings.showPoweredBy }, actor, now, BASE_URL);
    const after = await reload();
    expect(after.card.passUpdatedAt).toEqual(now);
    expect(after.card.currentMessage).toBe(before.currentMessage);
  });
});

describe("program saves and the reward line", () => {
  it("keeps a generated reward line in step with the rules", async () => {
    await reload();
    expect(business.design.rewardLine).toBe(defaultRewardLine(program.stampsRequired, program.rewardTitle));
    const version = business.designVersion;
    await updateProgram(db, business, program, { ...rulesOf(program), stampsRequired: 12 }, actor, later(), BASE_URL);
    await reload();
    expect(business.design.rewardLine).toBe(defaultRewardLine(12, program.rewardTitle));
    expect(business.designVersion).toBe(version + 1);
  });

  it("leaves a custom reward line alone unless asked to update it", async () => {
    await db
      .update(businesses)
      .set({ design: { ...business.design, rewardLine: "Buy 11, get your 12th coffee free" } })
      .where(eq(businesses.id, business.id));
    await reload();
    const version = business.designVersion;

    await updateProgram(db, business, program, { ...rulesOf(program), stampsRequired: 10 }, actor, later(), BASE_URL);
    await reload();
    expect(business.design.rewardLine).toBe("Buy 11, get your 12th coffee free");
    expect(business.designVersion).toBe(version);

    await updateProgram(db, business, program, { ...rulesOf(program), stampsRequired: 8 }, actor, later(), BASE_URL, {
      updateRewardLine: true,
    });
    await reload();
    expect(business.design.rewardLine).toBe(defaultRewardLine(8, program.rewardTitle));
    expect(business.designVersion).toBe(version + 1);
  });

  it("ignores the update flag when the reward rules didn't change", async () => {
    await db
      .update(businesses)
      .set({ design: { ...business.design, rewardLine: "Our own pitch" } })
      .where(eq(businesses.id, business.id));
    await reload();
    await updateProgram(db, business, program, { ...rulesOf(program), cooldownMinutes: 45 }, actor, later(), BASE_URL, {
      updateRewardLine: true,
    });
    await reload();
    expect(business.design.rewardLine).toBe("Our own pitch");
  });
});
