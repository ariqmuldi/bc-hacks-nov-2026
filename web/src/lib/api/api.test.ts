import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, cards, tapKeys, users, walletRegistrations } from "@/lib/db/schema";
import type { Business } from "@/lib/db/schema";
import { createBusiness } from "@/lib/services/businesses";
import { createAutomation } from "@/lib/services/campaigns";
import { addStamps, loadProgramContext, registerDevice } from "@/lib/services/cards";
import { triggerNearbyPromotion } from "@/lib/services/nearby";
import { currentDisplayCode } from "@/lib/services/taps";
import { DAY_MS, MINUTE_MS } from "@/lib/time";
import { cardForPass, isNotModified, registerPassDevice, unregisterPassDevice, updatedSerials } from "@/lib/wallet/web-service";
import { createTestDb } from "@/test/db";
import {
  loadActivity,
  loadBusinessBundles,
  loadCards,
  loadMessages,
  loadSavings,
  matchesQuery,
  requireOwnCard,
  serializeCardById,
} from "./data";
import { ApiError } from "./http";
import type { ApiCaller } from "./http";
import { serializeBusinessDetail, serializeBusinessSummary } from "./serializers";
import type { SerializeOptions } from "./serializers";
import { completeTap, handleTap, parseTapUrl } from "./taps";

// Noon on a Wednesday in Vancouver.
const T0 = new Date("2026-11-18T20:00:00.000Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * MINUTE_MS);
const BASE = "https://loop.test";
const options = (now: Date, origin: SerializeOptions["origin"] = null): SerializeOptions => ({
  baseUrl: BASE,
  now,
  origin,
});

let db: Db;
let cafe: Business;
let tapKeyPublicId: string;

async function newCaller(): Promise<ApiCaller> {
  const device = await registerDevice(db, { platform: "ios", appVersion: "test" });
  return { consumerId: device.consumerId, deviceId: device.deviceId };
}

const tapUrl = (query = "") => `${BASE}/t/${tapKeyPublicId}${query}`;

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_api", email: "api@example.com", name: "Owner", passwordHash: "x" });
  cafe = await createBusiness(db, {
    ownerUserId: "usr_api",
    name: "Contract Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.2664,
    longitude: -123.25,
    now: T0,
  });
  await db.update(businesses).set({ status: "live", verifiedAt: T0 }).where(eq(businesses.id, cafe.id));
  const far = await createBusiness(db, {
    ownerUserId: "usr_api",
    name: "Far Away Bakery",
    category: "bakery",
    address: "9 Distant Road",
    city: "Vancouver, BC",
    latitude: 49.28,
    longitude: -123.12,
    now: T0,
  });
  await db.update(businesses).set({ status: "live", verifiedAt: T0 }).where(eq(businesses.id, far.id));
  // Live but not verified by an admin: must stay out of the listing.
  const unverified = await createBusiness(db, {
    ownerUserId: "usr_api",
    name: "Unverified Tea",
    category: "bubble_tea",
    address: "2 Test Street",
    city: "Vancouver, BC",
    latitude: 49.2665,
    longitude: -123.2501,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, unverified.id));

  const ctx = await loadProgramContext(db, cafe.id);
  if (!ctx) throw new Error("missing context");
  cafe = ctx.business;
  const [key] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, cafe.id));
  tapKeyPublicId = key.publicId;
});

describe("businesses", () => {
  it("lists only live, verified businesses and fills distance when a location is given", async () => {
    const caller = await newCaller();
    const bundles = await loadBusinessBundles(db, { listed: true }, caller.consumerId, T0);
    expect(bundles.map((bundle) => bundle.business.name).sort()).toEqual(["Contract Café", "Far Away Bakery"]);

    const without = bundles.map((bundle) => serializeBusinessSummary(bundle, options(T0)));
    expect(without.every((summary) => summary.distanceMeters === null && summary.membership === null)).toBe(true);

    const near = bundles.map((bundle) =>
      serializeBusinessSummary(bundle, options(T0, { latitude: 49.2664, longitude: -123.25 })),
    );
    const cafeSummary = near.find((summary) => summary.id === cafe.id);
    expect(cafeSummary?.distanceMeters).toBe(0);
    expect(near.find((summary) => summary.name === "Far Away Bakery")?.distanceMeters).toBeGreaterThan(5000);
  });

  it("serializes every documented summary and detail field", async () => {
    const [bundle] = await loadBusinessBundles(db, { ids: [cafe.id] }, null, T0);
    const detail = serializeBusinessDetail(bundle, [], options(T0));
    expect(Object.keys(detail).sort()).toEqual(
      [
        "id", "slug", "name", "category", "tagline", "address", "city", "latitude", "longitude",
        "distanceMeters", "isOpenNow", "todayHours", "brand", "program", "activeOffer", "memberCount",
        "isNew", "membership", "description", "phone", "website", "hours", "offers", "terms",
      ].sort(),
    );
    expect(Object.keys(detail.brand).sort()).toEqual(
      ["accentColor", "backgroundColor", "foregroundColor", "heroImageUrl", "labelColor", "logoText", "logoUrl", "stampIcon"],
    );
    expect(detail.brand.logoUrl).toBeNull();
    expect(Object.keys(detail.program).sort()).toEqual(
      ["id", "name", "rewardTitle", "rewardValueCents", "stampsRequired", "summary"],
    );
    expect(detail.hours).toHaveLength(7);
    expect(detail.hours.map((day) => day.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Noon on a Wednesday, default hours 07:30–18:00.
    expect(detail.isOpenNow).toBe(true);
    expect(detail.todayHours).toBe("7:30 AM – 6:00 PM");
    expect(detail.isNew).toBe(true);
    expect(detail.phone).toBeNull();
  });

  it("matches search text against name, tagline and category", async () => {
    const [bundle] = await loadBusinessBundles(db, { ids: [cafe.id] }, null, T0);
    expect(matchesQuery(bundle, "contract")).toBe(true);
    expect(matchesQuery(bundle, "COFFEE")).toBe(true);
    expect(matchesQuery(bundle, "  ")).toBe(true);
    expect(matchesQuery(bundle, "noodles")).toBe(false);
  });
});

describe("tap links", () => {
  it("recognizes tap links and nothing else", () => {
    expect(parseTapUrl("https://loop.example/t/k_abc-123?k=Zx81")).toEqual({
      publicId: "k_abc-123",
      params: { k: "Zx81", e: null, c: null },
    });
    expect(parseTapUrl("https://loop.example/t/k_abc?e=AA&c=BB")?.params).toEqual({ k: null, e: "AA", c: "BB" });
    expect(parseTapUrl("https://loop.example/j/some-cafe")).toBeNull();
    expect(parseTapUrl("loop://tap?url=x")).toBeNull();
    expect(parseTapUrl("not a url")).toBeNull();
  });

  it("answers invalid for an unknown key without touching anything", async () => {
    const caller = await newCaller();
    const result = await handleTap({ db, caller, now: T0, options: options(T0) }, `${BASE}/t/not-a-real-key`);
    expect(result).toMatchObject({ outcome: "invalid", card: null, stampsEarned: 0, tapSession: null });
  });

  it("joins on the first tap, stamps on the next, and enforces the cooldown", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    expect(joined.outcome).toBe("joined");
    expect(joined.stampsEarned).toBe(1);
    expect(joined.card?.stamps).toBe(1);
    expect(joined.card?.lifetimeVisits).toBe(1);
    expect(joined.card?.business.membership?.cardId).toBe(joined.card?.id);
    expect(joined.card?.webCardUrl.startsWith(`${BASE}/c/`)).toBe(true);
    expect(joined.card?.latestMessage?.body).toContain("Welcome to Contract Café");

    const tooSoon = await handleTap({ db, caller, now: at(5), options: options(at(5)) }, tapUrl());
    expect(tooSoon.outcome).toBe("cooldown");
    expect(tooSoon.retryAfterSeconds).toBe(25 * 60);
    expect(tooSoon.card?.stamps).toBe(1);

    const later = at(45);
    const stamped = await handleTap({ db, caller, now: later, options: options(later) }, tapUrl());
    expect(stamped).toMatchObject({ outcome: "stamped", stampsEarned: 1, rewardEarned: false });
    expect(stamped.card?.stamps).toBe(2);
    expect(stamped.message).toBe("2/10. 8 more for a free coffee.");
  });

  it("accepts a counter code once", async () => {
    const caller = await newCaller();
    const [key] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, cafe.id));
    const { code } = await currentDisplayCode(db, key, T0);
    const first = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl(`?k=${code}`));
    expect(first.outcome).toBe("joined");
    const other = await newCaller();
    const replay = await handleTap({ db, caller: other, now: at(1), options: options(at(1)) }, tapUrl(`?k=${code}`));
    expect(replay.outcome).toBe("invalid");
    expect(replay.message).toContain("already used");
  });

  it("offers a choice when a reward is waiting, and each session works once", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const cardId = joined.card?.id ?? "";
    for (let day = 1; day <= 9; day++) {
      const when = new Date(T0.getTime() + day * DAY_MS);
      const result = await addStamps(db, { cardId, source: "staff", enforceCooldown: false, now: when });
      expect(result.ok).toBe(true);
    }
    const day10 = new Date(T0.getTime() + 10 * DAY_MS);
    const context = { db, caller, now: day10, options: options(day10) };

    const offered = await handleTap(context, tapUrl());
    expect(offered.outcome).toBe("reward_available");
    expect(offered.stampsEarned).toBe(0);
    expect(offered.card?.rewardsAvailable).toBe(1);
    expect(offered.card?.rewards[0]).toMatchObject({ title: "Free coffee", valueCents: 550 });
    expect(offered.card?.stamps).toBe(0);
    const session = offered.tapSession ?? "";
    expect(session.length).toBeGreaterThan(10);

    const redeemed = await completeTap(context, session, "redeem");
    expect(redeemed.outcome).toBe("redeemed");
    expect(redeemed.card?.rewardsAvailable).toBe(0);
    expect(redeemed.card?.totalSavedCents).toBe(550);
    expect((await completeTap(context, session, "redeem")).outcome).toBe("invalid");

    const savings = await loadSavings(db, caller, day10);
    expect(savings).toMatchObject({ currency: "CAD", totalSavedCents: 550, thisMonthCents: 550, rewardsRedeemed: 1 });
    expect(savings.byBusiness).toEqual([
      { businessId: cafe.id, businessName: "Contract Café", savedCents: 550, rewardsRedeemed: 1 },
    ]);
    expect((await loadSavings(db, caller, new Date(day10.getTime() + 40 * DAY_MS))).thisMonthCents).toBe(0);
  });

  it("lets the customer keep the reward and stamp instead", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const cardId = joined.card?.id ?? "";
    for (let day = 1; day <= 9; day++) {
      await addStamps(db, { cardId, source: "staff", enforceCooldown: false, now: new Date(T0.getTime() + day * DAY_MS) });
    }
    const day10 = new Date(T0.getTime() + 10 * DAY_MS);
    const context = { db, caller, now: day10, options: options(day10) };
    const offered = await handleTap(context, tapUrl());
    const kept = await completeTap(context, offered.tapSession ?? "", "stamp");
    expect(kept).toMatchObject({ outcome: "stamped", stampsEarned: 1 });
    expect(kept.card?.stamps).toBe(1);
    expect(kept.card?.rewardsAvailable).toBe(1);
  });
});

describe("cards", () => {
  it("orders cards, guards ownership, and hides removed cards", async () => {
    const caller = await newCaller();
    const stranger = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const cardId = joined.card?.id ?? "";

    const mine = await loadCards(db, caller, options(T0));
    expect(mine.map((card) => card.id)).toEqual([cardId]);
    expect(Object.keys(mine[0]).sort()).toEqual(
      [
        "id", "businessId", "business", "stamps", "stampsRequired", "rewardsAvailable", "rewards",
        "lifetimeVisits", "totalSavedCents", "joinedAt", "lastVisitAt", "marketingOptIn", "scanCode",
        "latestMessage", "activeOffer", "walletPassAvailable", "webCardUrl", "nearbyPromotions", "referral",
      ].sort(),
    );
    expect(mine[0].walletPassAvailable).toBe(false);
    // Every card can invite friends by default; the link carries a public code, not the card's secret.
    expect(mine[0].referral).toEqual({
      url: expect.stringMatching(new RegExp(`^${BASE}/r/[2-9A-Z]{8}$`)),
      friendStamps: 1,
      friendStartStamps: 2,
      referrerStamps: 1,
      friendsJoined: 0,
      friendsRewarded: 0,
    });
    expect(mine[0].referral?.url).not.toContain(mine[0].webCardUrl.split("/c/")[1]);
    expect(mine[0].joinedAt).toBe(T0.toISOString());
    expect(await loadCards(db, stranger, options(T0))).toEqual([]);

    await expect(requireOwnCard(db, stranger, cardId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(requireOwnCard(db, caller, "crd_missing")).rejects.toBeInstanceOf(ApiError);
    await expect(requireOwnCard(db, caller, "crd_missing")).rejects.toMatchObject({ code: "not_found" });
    expect(await serializeCardById(db, cardId, stranger, options(T0))).toBeNull();

    const activity = await loadActivity(db, cardId);
    expect(activity).toEqual([
      expect.objectContaining({ type: "join", title: "Joined", detail: "Welcome stamp added", stampsDelta: 1 }),
    ]);

    await db.update(cards).set({ removedAt: at(1) }).where(eq(cards.id, cardId));
    expect(await loadCards(db, caller, options(at(2)))).toEqual([]);
    await expect(requireOwnCard(db, caller, cardId)).rejects.toMatchObject({ code: "not_found" });
  });

  it("returns messages newest first and only strictly after `since`", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const cardId = joined.card?.id ?? "";
    await handleTap({ db, caller, now: at(60), options: options(at(60)) }, tapUrl());

    const all = await loadMessages(db, { cardIds: [cardId], limit: 100 });
    expect(all.map((message) => message.sentAt)).toEqual([at(60).toISOString(), T0.toISOString()]);
    expect(all[0]).toMatchObject({
      cardId,
      businessId: cafe.id,
      businessName: "Contract Café",
      kind: "transactional",
      offer: null,
    });
    expect(await loadMessages(db, { cardIds: [cardId], since: T0, limit: 100 })).toHaveLength(1);
    expect(await loadMessages(db, { cardIds: [cardId], since: at(60), limit: 100 })).toHaveLength(0);
    expect(await loadMessages(db, { cardIds: [], limit: 100 })).toEqual([]);
  });

  it("lists nearby promotions on the card and flags the messages they send", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const cardId = joined.card?.id ?? "";
    const created = await createAutomation(db, {
      business: cafe,
      automation: {
        name: "Library",
        segment: "all",
        trigger: {
          type: "nearby",
          spots: [{ id: "s1", label: "Koerner Library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200 }],
          activeHours: { weekdays: [1, 2, 3, 4, 5], startHour: 9, endHour: 18 },
        },
        variants: [{ id: "a", body: "Free cookie with any drink, two minutes away.", weight: 1 }],
        offerTemplate: null,
        holdoutPercent: 0,
        priority: 65,
        cooldownDays: 1,
        active: true,
      },
      actor: { type: "user", id: "usr_api", name: "Owner" },
      now: T0,
    });
    if (!created.ok) throw new Error(created.reason);

    const [card] = await loadCards(db, caller, options(at(5)));
    expect(card.nearbyPromotions).toEqual([
      {
        id: created.campaign.id,
        spots: [{ id: "s1", latitude: 49.2667, longitude: -123.255, radiusMeters: 200 }],
        activeHours: { weekdays: [1, 2, 3, 4, 5], startHour: 9, endHour: 18, timeZone: "America/Vancouver" },
      },
    ]);

    const result = await triggerNearbyPromotion(db, { campaignId: created.campaign.id, consumerId: caller.consumerId, now: at(10) });
    expect(result.status).toBe("sent");
    const listed = await loadMessages(db, { cardIds: [cardId], limit: 100 });
    expect(listed[0]).toMatchObject({ body: "Free cookie with any drink, two minutes away.", shownAsNearbyAlert: true });
    expect(listed.slice(1).every((message) => !message.shownAsNearbyAlert)).toBe(true);
  });
});

describe("Apple Wallet web service", () => {
  it("registers, reports updates since a tag, and marks the card removed when the last device goes", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const [card] = await db.select().from(cards).where(eq(cards.id, joined.card?.id ?? ""));
    const passTypeId = "pass.com.loop.test";

    expect(await cardForPass(db, card.serial, "wrong-token")).toBeNull();
    expect(await cardForPass(db, card.serial, null)).toBeNull();
    expect(await cardForPass(db, "no-such-serial", card.walletAuthToken)).toBeNull();
    expect((await cardForPass(db, card.serial, card.walletAuthToken))?.id).toBe(card.id);

    const registration = { deviceLibraryId: "device-1", passTypeId, serial: card.serial };
    expect(await registerPassDevice(db, card, { ...registration, pushToken: "token-a", now: at(1) })).toBe("created");
    expect(await registerPassDevice(db, card, { ...registration, pushToken: "token-b", now: at(2) })).toBe("exists");
    const [stored] = await db.select().from(walletRegistrations).where(eq(walletRegistrations.serial, card.serial));
    expect(stored.pushToken).toBe("token-b");
    const [installed] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(installed.appleInstalledAt?.getTime()).toBe(at(1).getTime());

    const first = await updatedSerials(db, { deviceLibraryId: "device-1", passTypeId, since: null });
    expect(first?.serialNumbers).toEqual([card.serial]);
    expect(await updatedSerials(db, { deviceLibraryId: "device-1", passTypeId, since: first?.lastUpdated ?? "" })).toBeNull();
    expect(await updatedSerials(db, { deviceLibraryId: "unknown-device", passTypeId, since: null })).toBeNull();

    await handleTap({ db, caller, now: at(90), options: options(at(90)) }, tapUrl());
    const second = await updatedSerials(db, { deviceLibraryId: "device-1", passTypeId, since: first?.lastUpdated ?? "" });
    expect(second?.serialNumbers).toEqual([card.serial]);
    expect(Number(second?.lastUpdated)).toBe(at(90).getTime());

    await unregisterPassDevice(db, installed, { ...registration, now: at(120) });
    const [removed] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(removed.removedAt?.getTime()).toBe(at(120).getTime());
    // No device holds the pass any more, so the card must not claim to be in Wallet:
    // that is what lets the customer be offered the pass again.
    expect(removed.appleInstalledAt).toBeNull();

    // Adding the pass again brings the member back.
    await registerPassDevice(db, removed, { ...registration, pushToken: "token-c", now: at(130) });
    const [restored] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(restored.removedAt).toBeNull();
    expect(restored.appleInstalledAt?.getTime()).toBe(at(130).getTime());
  });

  it("keeps the card in Wallet while another device still holds the pass", async () => {
    const caller = await newCaller();
    const joined = await handleTap({ db, caller, now: T0, options: options(T0) }, tapUrl());
    const [card] = await db.select().from(cards).where(eq(cards.id, joined.card?.id ?? ""));
    const passTypeId = "pass.com.loop.test";
    const phone = { deviceLibraryId: "phone", passTypeId, serial: card.serial };
    const watch = { deviceLibraryId: "watch", passTypeId, serial: card.serial };
    await registerPassDevice(db, card, { ...phone, pushToken: "token-phone", now: at(1) });
    await registerPassDevice(db, card, { ...watch, pushToken: "token-watch", now: at(2) });

    await unregisterPassDevice(db, card, { ...phone, now: at(3) });
    const [held] = await db.select().from(cards).where(eq(cards.id, card.id));
    expect(held.removedAt).toBeNull();
    expect(held.appleInstalledAt?.getTime()).toBe(at(1).getTime());
  });

  it("compares If-Modified-Since at one-second precision", () => {
    const updated = new Date("2026-11-28T13:26:56.641Z");
    expect(isNotModified(null, updated)).toBe(false);
    expect(isNotModified("garbage", updated)).toBe(false);
    expect(isNotModified(updated.toUTCString(), updated)).toBe(true);
    expect(isNotModified(new Date(updated.getTime() - 2000).toUTCString(), updated)).toBe(false);
  });
});
