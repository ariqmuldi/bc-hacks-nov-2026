import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { JoinDetails, TapState } from "@/components/customer/types";
import type { Db } from "@/lib/db/client";
import { businesses, cards, consumers, devices, events, rewards, tapKeys, users, walletRegistrations } from "@/lib/db/schema";
import type { Business, TapKey } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { DAY_MS, MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { createBusiness } from "./businesses";
import { adjustStamps, consumerForDeviceToken, registerDevice } from "./cards";
import { cardByAccessToken, toBrandView, walletEntries } from "./customer-view";
import { adoptConsumer, linkBrowserToConsumer } from "./identity";
import { deleteConsumerData, exportConsumerData } from "./privacy";
import { claimTap, completeTap, joinByQr, joinFromTap, joinProfile } from "./tap-flow";
import { createTapKey, currentDisplayCode } from "./taps";

// Noon in Vancouver on a weekday.
const T0 = new Date("2026-11-18T20:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * MINUTE_MS);
const days = (n: number) => new Date(T0.getTime() + n * DAY_MS);

const anonymous: JoinDetails = { firstName: "", birthdayMonth: null, birthdayDay: null, marketingOptIn: true };

let db: Db;
let business: Business;
let staticKey: TapKey;
let displayKey: TapKey;

async function newBusiness(name: string, live: boolean): Promise<Business> {
  const created = await createBusiness(db, {
    ownerUserId: "usr_flow",
    name,
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: null,
    longitude: null,
    now: T0,
  });
  if (live) await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  return { ...created, status: live ? "live" : created.status };
}

/** A fresh browser that taps the static key and joins. Returns its cookie value and the joined state. */
async function joinByTap(at: Date, details: JoinDetails = anonymous) {
  const claim = await claimTap(db, { key: staticKey.publicId, params: {}, deviceToken: null, allowNotLive: false, now: at });
  if (claim.status !== "join") throw new Error(`expected a join screen, got ${claim.status}`);
  const joined = await joinFromTap(db, { sessionId: claim.sessionId, deviceToken: null, details, now: at });
  if (joined.state.status !== "joined" || !joined.newDeviceToken) throw new Error("join failed");
  return { deviceToken: joined.newDeviceToken, card: joined.state.card };
}

function tap(deviceToken: string | null, at: Date, key = staticKey.publicId, params = {}): Promise<TapState> {
  return claimTap(db, { key, params, deviceToken, allowNotLive: false, now: at });
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_flow", email: "flow@example.com", name: "Flow Owner", passwordHash: "x" });
  business = await newBusiness("Flow Café", true);
  [staticKey] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, business.id));
  displayKey = await createTapKey(db, { businessId: business.id, name: "Display only", mode: "secure", now: T0 });
});

describe("first tap", () => {
  it("offers to join, then joins with the welcome stamp and remembers the browser", async () => {
    const { deviceToken, card } = await joinByTap(T0, { ...anonymous, firstName: "  Sam   Lee ", marketingOptIn: false });
    expect(card.stamps).toBe(1);
    expect(card.displayName).toBe("Sam Lee");
    expect(card.marketingOptIn).toBe(false);
    expect(await consumerForDeviceToken(db, deviceToken)).not.toBeNull();
    const log = await db.select().from(events).where(eq(events.cardId, card.id));
    expect(log.map((event) => [event.type, event.isVisit, event.tapKeyId])).toEqual([["join", true, staticKey.id]]);
  });

  it("can't reuse a join session, or one that has expired", async () => {
    const claim = await tap(null, T0);
    if (claim.status !== "join") throw new Error("expected join");
    const first = await joinFromTap(db, { sessionId: claim.sessionId, deviceToken: null, details: anonymous, now: T0 });
    expect(first.state.status).toBe("joined");
    const again = await joinFromTap(db, { sessionId: claim.sessionId, deviceToken: null, details: anonymous, now: T0 });
    expect(again.state).toMatchObject({ status: "error", reason: "session_expired" });

    const late = await tap(null, T0);
    if (late.status !== "join") throw new Error("expected join");
    const expired = await joinFromTap(db, { sessionId: late.sessionId, deviceToken: null, details: anonymous, now: minutes(6) });
    expect(expired.state).toMatchObject({ status: "error", reason: "session_expired" });
    expect(expired.newDeviceToken).toBeNull();
  });

  it("keeps only a complete, real birthday", () => {
    expect(joinProfile({ ...anonymous, birthdayMonth: 2, birthdayDay: 30 })).toMatchObject({ birthdayMonth: null, birthdayDay: null });
    expect(joinProfile({ ...anonymous, birthdayMonth: 2, birthdayDay: 29 })).toMatchObject({ birthdayMonth: 2, birthdayDay: 29 });
    expect(joinProfile({ ...anonymous, firstName: "x".repeat(60) }).displayName).toHaveLength(40);
    expect(joinProfile(anonymous).displayName).toBeNull();
  });
});

describe("repeat taps", () => {
  it("stamps a known phone straight away and enforces the cooldown", async () => {
    const { deviceToken } = await joinByTap(T0);
    const tooSoon = await tap(deviceToken, minutes(5));
    expect(tooSoon).toMatchObject({ status: "error", reason: "cooldown", retryAfterSeconds: 25 * 60 });
    if (tooSoon.status === "error") expect(tooSoon.card?.stamps).toBe(1);

    const next = await tap(deviceToken, days(1));
    expect(next).toMatchObject({ status: "stamped", earned: 1, rewardsEarned: 0 });
    if (next.status === "stamped") expect(next.card.stamps).toBe(2);
  });

  it("asks before using a reward, and redeems it exactly once", async () => {
    const { deviceToken, card } = await joinByTap(T0);
    await adjustStamps(db, {
      businessId: business.id,
      cardId: card.id,
      delta: 8,
      reason: "Paper card transfer",
      actor: { type: "user", id: "usr_flow", name: "Flow Owner" },
      notify: false,
      now: minutes(1),
    });
    const completing = await tap(deviceToken, days(1));
    expect(completing).toMatchObject({ status: "stamped", rewardsEarned: 1 });
    if (completing.status === "stamped") {
      expect(completing.card.stamps).toBe(0);
      expect(completing.card.rewards).toHaveLength(1);
    }

    const choice = await tap(deviceToken, days(2));
    if (choice.status !== "choose") throw new Error(`expected a choice, got ${choice.status}`);
    // Asking the question hasn't stamped the card yet.
    expect(choice.card.stamps).toBe(0);

    const redeemed = await completeTap(db, { sessionId: choice.sessionId, action: "redeem", deviceToken, now: days(2) });
    if (redeemed.status !== "redeemed") throw new Error(`expected a redemption, got ${redeemed.status}`);
    expect(redeemed.rewardTitle).toBe("Free coffee");
    expect(redeemed.code).toMatch(/^R-[0-9A-Z]{4}$/);
    expect(redeemed.card.rewards).toHaveLength(0);
    // Using the reward is not a purchase, so it adds no stamp.
    expect(redeemed.card.stamps).toBe(0);

    const replay = await completeTap(db, { sessionId: choice.sessionId, action: "redeem", deviceToken, now: days(2) });
    expect(replay).toMatchObject({ status: "error", reason: "session_expired" });
    const used = await db.select().from(rewards).where(eq(rewards.cardId, card.id));
    expect(used.filter((reward) => reward.redeemedAt !== null)).toHaveLength(1);
  });

  it("stamps instead when the customer saves the reward for later", async () => {
    const { deviceToken, card } = await joinByTap(T0);
    await adjustStamps(db, {
      businessId: business.id,
      cardId: card.id,
      delta: 9,
      reason: "Paper card transfer",
      actor: { type: "user", id: "usr_flow", name: "Flow Owner" },
      notify: false,
      now: minutes(1),
    });
    const choice = await tap(deviceToken, days(1));
    if (choice.status !== "choose") throw new Error(`expected a choice, got ${choice.status}`);
    const saved = await completeTap(db, { sessionId: choice.sessionId, action: "stamp", deviceToken, now: days(1) });
    expect(saved).toMatchObject({ status: "stamped", earned: 1 });
    if (saved.status === "stamped") {
      expect(saved.card.stamps).toBe(1);
      expect(saved.card.rewards).toHaveLength(1);
    }
  });

  it("refuses a blocked card", async () => {
    const { deviceToken, card } = await joinByTap(T0);
    await db.update(cards).set({ blockedAt: T0 }).where(eq(cards.id, card.id));
    expect(await tap(deviceToken, days(1))).toMatchObject({ status: "error", reason: "blocked" });
  });
});

describe("proof of presence", () => {
  it("accepts each counter-display code once", async () => {
    const { deviceToken } = await joinByTap(T0);
    const first = await currentDisplayCode(db, displayKey, days(1));
    const stamped = await tap(deviceToken, days(1), displayKey.publicId, { k: first.code });
    expect(stamped.status).toBe("stamped");

    const reused = await tap(deviceToken, days(2), displayKey.publicId, { k: first.code });
    expect(reused).toMatchObject({ status: "error", reason: "used_code" });

    const second = await currentDisplayCode(db, displayKey, days(2));
    expect(second.code).not.toBe(first.code);
    const expired = await tap(deviceToken, new Date(days(2).getTime() + 2 * MINUTE_MS), displayKey.publicId, { k: second.code });
    expect(expired).toMatchObject({ status: "error", reason: "expired_code" });
  });

  it("still shows a member their card when the code is spent, so a reloaded page isn't a dead end", async () => {
    // Its own key, so codes left over here can't be handed to another test.
    const key = await createTapKey(db, { businessId: business.id, name: "Reload check", mode: "secure", now: T0 });
    const { deviceToken, card } = await joinByTap(T0);
    const code = await currentDisplayCode(db, key, days(1));
    await tap(deviceToken, days(1), key.publicId, { k: code.code });

    const reloaded = await tap(deviceToken, days(1), key.publicId, { k: code.code });
    expect(reloaded).toMatchObject({ status: "error", reason: "used_code", card: { id: card.id, stamps: 2 } });

    const next = await currentDisplayCode(db, key, days(1));
    const late = await tap(deviceToken, new Date(days(1).getTime() + 2 * MINUTE_MS), key.publicId, { k: next.code });
    expect(late).toMatchObject({ status: "error", reason: "expired_code", card: { id: card.id } });

    // A phone we don't know gets no card, and neither does a member who has left.
    expect(await tap(null, days(1), key.publicId, { k: code.code })).toMatchObject({ reason: "used_code", card: null });
    await db.update(cards).set({ removedAt: days(1) }).where(eq(cards.id, card.id));
    expect(await tap(deviceToken, days(1), key.publicId, { k: code.code })).toMatchObject({ reason: "used_code", card: null });
    // A made-up code says nothing about who is asking.
    expect(await tap(deviceToken, days(1), key.publicId, { k: "made-up" })).toMatchObject({ reason: "invalid_link", card: null });
  });

  it("rejects a secure key's bare link, a made-up code and an unknown key", async () => {
    expect(await tap(null, T0, displayKey.publicId)).toMatchObject({ status: "error", reason: "needs_tap" });
    expect(await tap(null, T0, displayKey.publicId, { k: "made-up" })).toMatchObject({ status: "error", reason: "invalid_link" });
    expect(await tap(null, T0, "k_nope")).toMatchObject({ status: "error", reason: "invalid_link" });
  });

  it("refuses a switched-off key", async () => {
    const off = await createTapKey(db, { businessId: business.id, name: "Lost fob", mode: "static", now: T0 });
    await db.update(tapKeys).set({ active: false }).where(eq(tapKeys.id, off.id));
    expect(await tap(null, T0, off.publicId)).toMatchObject({ status: "error", reason: "inactive_key" });
  });

  it("keeps a program that isn't live closed to everyone but its own team", async () => {
    const draft = await newBusiness("Draft Bakery", false);
    const [key] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, draft.id));
    const closed = await claimTap(db, { key: key.publicId, params: {}, deviceToken: null, allowNotLive: false, now: T0 });
    expect(closed).toMatchObject({ status: "error", reason: "not_live" });
    const team = await claimTap(db, { key: key.publicId, params: {}, deviceToken: null, allowNotLive: true, now: T0 });
    expect(team.status).toBe("join");

    const qr = await joinByQr(db, { slug: draft.slug, deviceToken: null, details: anonymous, allowNotLive: false, now: T0 });
    expect(qr.result).toEqual({ ok: false, reason: "not_live" });
    expect(qr.newDeviceToken).toBeNull();
  });
});

describe("joining from the poster", () => {
  it("gives a card without counting a visit, and never a second card", async () => {
    const first = await joinByQr(db, { slug: business.slug, deviceToken: null, details: anonymous, allowNotLive: false, now: T0 });
    if (!first.result.ok || !first.newDeviceToken) throw new Error("QR join failed");
    expect(first.result.created).toBe(true);
    const found = await cardByAccessToken(db, first.result.accessToken);
    expect(found?.card).toMatchObject({ source: "qr", stamps: 1, visitCount: 0, lastVisitAt: null });

    const again = await joinByQr(db, {
      slug: business.slug,
      deviceToken: first.newDeviceToken,
      details: anonymous,
      allowNotLive: false,
      now: minutes(1),
    });
    expect(again.result).toMatchObject({ ok: true, accessToken: first.result.accessToken, created: false });
    expect(again.newDeviceToken).toBeNull();

    // The poster can't stamp, but a real tap right after joining from it can.
    const firstTap = await tap(first.newDeviceToken, minutes(2));
    expect(firstTap).toMatchObject({ status: "stamped", earned: 1 });
  });

  it("reports an unknown business", async () => {
    const result = await joinByQr(db, { slug: "no-such-place", deviceToken: null, details: anonymous, allowNotLive: false, now: T0 });
    expect(result.result).toEqual({ ok: false, reason: "not_found" });
  });

  it("describes the program for the join screen", async () => {
    const found = await cardByAccessToken(db, (await joinByTap(T0)).card.accessToken);
    if (!found) throw new Error("card missing");
    expect(await toBrandView(db, found.ctx)).toMatchObject({
      name: "Flow Café",
      stampsRequired: 10,
      welcomeStamps: 1,
      rewardTitle: "Free coffee",
      birthdayTreat: false,
      live: true,
    });
  });
});

describe("leaving and coming back", () => {
  it("restores the old card with its stamps and adds the visit's stamp", async () => {
    const { deviceToken, card } = await joinByTap(T0);
    await tap(deviceToken, days(1));
    await db.update(cards).set({ removedAt: days(2) }).where(eq(cards.id, card.id));

    const back = await tap(deviceToken, days(3));
    if (back.status !== "join") throw new Error(`expected to be asked to join again, got ${back.status}`);
    const rejoined = await joinFromTap(db, { sessionId: back.sessionId, deviceToken, details: anonymous, now: days(3) });
    expect(rejoined.newDeviceToken).toBeNull();
    expect(rejoined.state).toMatchObject({ status: "stamped", earned: 1 });
    if (rejoined.state.status === "stamped") {
      expect(rejoined.state.card.id).toBe(card.id);
      expect(rejoined.state.card.stamps).toBe(3);
      expect(rejoined.state.card.removed).toBe(false);
    }
  });

  it("welcomes them back with their card when the visit can't be stamped yet", async () => {
    const { deviceToken, card } = await joinByTap(T0);
    await db.update(cards).set({ removedAt: minutes(5) }).where(eq(cards.id, card.id));

    const back = await tap(deviceToken, minutes(10));
    if (back.status !== "join") throw new Error(`expected to be asked to join again, got ${back.status}`);
    const rejoined = await joinFromTap(db, { sessionId: back.sessionId, deviceToken, details: anonymous, now: minutes(10) });
    // Inside the cooldown there is no new stamp, but they asked for their card and got it back.
    expect(rejoined.state).toMatchObject({ status: "joined", returning: true, card: { id: card.id, stamps: 1, removed: false } });
  });

  it("doesn't mark a first join as a return", async () => {
    const claim = await tap(null, T0);
    if (claim.status !== "join") throw new Error("expected join");
    const first = await joinFromTap(db, { sessionId: claim.sessionId, deviceToken: null, details: anonymous, now: T0 });
    expect(first.state.status).toBe("joined");
    expect(first.state).not.toHaveProperty("returning", true);
  });
});

describe("linking a browser to a card", () => {
  it("links a fresh browser, and is a no-op the second time", async () => {
    const { card } = await joinByTap(T0);
    const found = await cardByAccessToken(db, card.accessToken);
    if (!found) throw new Error("card missing");
    const linked = await linkBrowserToConsumer(db, null, found.card.consumerId);
    if (linked.status !== "linked") throw new Error(`expected linked, got ${linked.status}`);
    expect(await linkBrowserToConsumer(db, linked.deviceToken, found.card.consumerId)).toEqual({ status: "already_linked" });
    // A tap from the newly linked browser finds the same card.
    const stamped = await tap(linked.deviceToken, days(1));
    if (stamped.status !== "stamped") throw new Error(`expected a stamp, got ${stamped.status}`);
    expect(stamped.card.id).toBe(card.id);
  });

  it("asks before merging a browser that already holds other cards, then merges on request", async () => {
    const other = await newBusiness("Second Shop", true);
    const mine = await joinByTap(T0);
    const mineFound = await cardByAccessToken(db, mine.card.accessToken);
    if (!mineFound) throw new Error("card missing");

    // A different browser that already has a card at another business.
    const theirs = await joinByQr(db, { slug: other.slug, deviceToken: null, details: anonymous, allowNotLive: false, now: T0 });
    if (!theirs.result.ok || !theirs.newDeviceToken) throw new Error("setup failed");

    const outcome = await linkBrowserToConsumer(db, theirs.newDeviceToken, mineFound.card.consumerId);
    expect(outcome).toEqual({ status: "conflict", otherCards: 1 });
    // Nothing moved yet.
    expect((await consumerForDeviceToken(db, theirs.newDeviceToken))?.consumerId).not.toBe(mineFound.card.consumerId);

    expect(await adoptConsumer(db, theirs.newDeviceToken, mineFound.card.consumerId)).toEqual({ status: "adopted" });
    expect((await consumerForDeviceToken(db, theirs.newDeviceToken))?.consumerId).toBe(mineFound.card.consumerId);
    const wallet = await walletEntries(db, mineFound.card.consumerId, T0);
    expect(wallet.map((entry) => entry.brand.name).sort()).toEqual(["Flow Café", "Second Shop"]);
  });

  it("folds in a browser whose identity holds no cards without asking", async () => {
    const { card } = await joinByTap(T0);
    const found = await cardByAccessToken(db, card.accessToken);
    if (!found) throw new Error("card missing");
    const empty = await registerDevice(db, { platform: "web" });
    expect(await linkBrowserToConsumer(db, empty.deviceToken, found.card.consumerId)).toEqual({ status: "adopted" });
    expect((await consumerForDeviceToken(db, empty.deviceToken))?.consumerId).toBe(found.card.consumerId);
  });
});

describe("data rights", () => {
  it("exports what is stored, and deletes the person everywhere", async () => {
    const other = await newBusiness("Third Place", true);
    const { deviceToken, card } = await joinByTap(T0, { ...anonymous, firstName: "Robin" });
    await tap(deviceToken, days(1));
    await joinByQr(db, { slug: other.slug, deviceToken, details: anonymous, allowNotLive: false, now: days(1) });
    const found = await cardByAccessToken(db, card.accessToken);
    if (!found) throw new Error("card missing");
    const consumerId = found.card.consumerId;
    await db.insert(walletRegistrations).values({
      id: newId("wr"),
      deviceLibraryId: "device-library-1",
      passTypeId: "pass.test",
      serial: found.card.serial,
      pushToken: "push-token",
    });

    const exported = await exportConsumerData(db, consumerId, days(2));
    expect(exported.cards.map((entry) => entry.business).sort()).toEqual(["Flow Café", "Third Place"]);
    const cafe = exported.cards.find((entry) => entry.business === "Flow Café");
    expect(cafe).toMatchObject({ name: "Robin", stamps: 2, visits: 2 });
    expect(cafe?.history.map((entry) => entry.type).sort()).toEqual(["join", "stamp"]);
    expect(cafe?.messages.length).toBeGreaterThan(0);
    expect(exported.devices).toHaveLength(1);
    // The export is about the person; it must not carry the secrets that open the card.
    expect(JSON.stringify(exported)).not.toContain(found.card.accessToken);

    const summary = await deleteConsumerData(db, consumerId);
    expect(summary.cards).toBe(2);
    expect(await db.select().from(consumers).where(eq(consumers.id, consumerId))).toHaveLength(0);
    expect(await db.select().from(cards).where(eq(cards.consumerId, consumerId))).toHaveLength(0);
    expect(await db.select().from(events).where(eq(events.cardId, card.id))).toHaveLength(0);
    expect(await db.select().from(devices).where(eq(devices.consumerId, consumerId))).toHaveLength(0);
    expect(await db.select().from(walletRegistrations).where(eq(walletRegistrations.serial, found.card.serial))).toHaveLength(0);
    expect(await cardByAccessToken(db, card.accessToken)).toBeNull();
    // The browser is a stranger again: the next tap offers to join.
    expect((await tap(deviceToken, days(3))).status).toBe("join");
  });
});
