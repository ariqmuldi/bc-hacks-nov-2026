import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { businesses, cards, events, messages, programs, referrals, rewards, users } from "@/lib/db/schema";
import type { Business, Card } from "@/lib/db/schema";
import { REFERRAL_CAP } from "@/lib/domain/referrals";
import { DAY_MS, MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { createBusiness } from "./businesses";
import {
  addStamps,
  availableRewards,
  joinProgram,
  loadProgramContext,
  markCardRemoved,
  registerDevice,
  undoEvent,
} from "./cards";
import { deleteConsumerData } from "./privacy";
import { cardByReferralCode, inviteForJoin, referralStats, referralSummary } from "./referrals";

// A weekday at noon in Vancouver, well outside quiet hours.
const T0 = new Date("2026-11-18T20:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * MINUTE_MS);
const days = (n: number) => new Date(T0.getTime() + n * DAY_MS);
const BASE_URL = "https://loop.example";

let db: Db;
let cafe: Business;
let bakery: Business;
let seq = 0;

async function makeBusiness(name: string): Promise<Business> {
  seq += 1;
  const created = await createBusiness(db, {
    ownerUserId: "usr_test",
    name,
    category: "coffee",
    address: `${seq} Test Street`,
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  // No cooldown between taps, so a test can stamp the same card twice in a row.
  await db.update(programs).set({ cooldownMinutes: 0 }).where(eq(programs.businessId, created.id));
  return created;
}

async function ctxOf(business: Business) {
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  return ctx;
}

async function newConsumer(): Promise<string> {
  return (await registerDevice(db, { platform: "web" })).consumerId;
}

/** A member who joined at the counter, ready to invite friends. */
async function member(business: Business, at = T0): Promise<Card> {
  const joined = await joinProgram(db, {
    ctx: await ctxOf(business),
    consumerId: await newConsumer(),
    source: "tap",
    isVisit: true,
    marketingOptIn: true,
    now: at,
  });
  return joined.card;
}

/** A friend joining through the counter poster (not a visit) with an invite code. */
async function joinByQr(business: Business, code: string | null, at = T0, consumerId?: string) {
  return joinProgram(db, {
    ctx: await ctxOf(business),
    consumerId: consumerId ?? (await newConsumer()),
    source: "qr",
    isVisit: false,
    marketingOptIn: true,
    referralCode: code,
    now: at,
  });
}

async function tap(cardId: string, at: Date) {
  return addStamps(db, { cardId, source: "tap", enforceCooldown: true, now: at });
}

async function cardById(id: string): Promise<Card> {
  const [card] = await db.select().from(cards).where(eq(cards.id, id)).limit(1);
  if (!card) throw new Error("missing card");
  return card;
}

async function referralFor(friendCardId: string) {
  const [row] = await db.select().from(referrals).where(eq(referrals.friendCardId, friendCardId)).limit(1);
  return row ?? null;
}

async function eventsOf(cardId: string) {
  return db.select().from(events).where(eq(events.cardId, cardId)).orderBy(events.createdAt, events.id);
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_test", email: "owner@example.com", name: "Test Owner", passwordHash: "x" });
  cafe = await makeBusiness("Test Café");
  bakery = await makeBusiness("Test Bakery");
});

describe("invite codes", () => {
  it("gives every new card its own readable code, found again in any case", async () => {
    const maya = await member(cafe);
    const sam = await member(cafe);
    expect(maya.referralCode).toMatch(/^[2-9A-Z]{8}$/);
    expect(maya.referralCode).not.toBe(sam.referralCode);
    // The code is public; it must never be the secret that owns the card.
    expect(maya.referralCode).not.toBe(maya.accessToken);
    const found = await cardByReferralCode(db, maya.referralCode.toLowerCase());
    expect(found?.card.id).toBe(maya.id);
    expect(await cardByReferralCode(db, "NOPE0000")).toBeNull();
    expect(await cardByReferralCode(db, "not a code!")).toBeNull();
  });
});

describe("a friend joining through an invite", () => {
  it("starts with the welcome stamp plus the bonus, and the inviter waits for a visit", async () => {
    const maya = await member(cafe);
    const joined = await joinByQr(cafe, maya.referralCode);

    expect(joined.created).toBe(true);
    expect(joined.referred).toBe(true);
    expect(joined.card.stamps).toBe(2);
    expect(joined.card.lifetimeStamps).toBe(2);
    expect(joined.card.source).toBe("referral");
    expect(joined.card.currentMessage).toContain("with your friend's bonus");

    // Both events share a timestamp, so look them up by type rather than by order.
    const log = await eventsOf(joined.card.id);
    expect(log.map((event) => [event.type, event.stampsDelta]).sort()).toEqual([
      ["join", 1],
      ["referral_bonus", 1],
    ]);
    const join = log.find((event) => event.type === "join");
    const bonus = log.find((event) => event.type === "referral_bonus");
    // The join event still says how they joined (the poster), even though the card is tagged as a referral.
    expect(join?.source).toBe("qr");
    expect(bonus?.meta?.referralRole).toBe("friend");

    const referral = await referralFor(joined.card.id);
    expect(referral).toMatchObject({ status: "pending", referrerCardId: maya.id, friendStamps: 1, referrerStamps: 1 });
    expect(referral?.expiresAt.getTime()).toBe(T0.getTime() + 60 * DAY_MS);
    // Nothing for the inviter yet: anyone could "invite" themselves from a private tab.
    expect((await cardById(maya.id)).stamps).toBe(1);
  });

  it("pays the inviter at the friend's first in-person visit, once", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;

    const first = await tap(sam.id, minutes(60));
    expect(first.ok).toBe(true);
    const paid = await cardById(maya.id);
    expect(paid.stamps).toBe(2);
    expect(paid.lifetimeStamps).toBe(2);
    // A bonus is not a visit: Maya's own visit count and cooldown don't move.
    expect(paid.visitCount).toBe(1);
    expect(paid.lastVisitAt?.getTime()).toBe(T0.getTime());
    expect(paid.currentMessage).toBe("A friend you invited just visited! +1 stamp. 2/10. 8 more for a free coffee.");

    const mayaLog = await eventsOf(maya.id);
    expect(mayaLog.at(-1)).toMatchObject({ type: "referral_bonus", stampsDelta: 1, isVisit: false, source: "system" });
    expect(mayaLog.at(-1)?.meta?.referralRole).toBe("referrer");
    const [sent] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.cardId, maya.id), eq(messages.body, paid.currentMessage ?? "")));
    expect(sent).toMatchObject({ kind: "transactional", status: "sent" });
    expect(await referralFor(sam.id)).toMatchObject({ status: "rewarded" });

    await tap(sam.id, minutes(120));
    expect((await cardById(maya.id)).stamps).toBe(2);
  });

  it("pays straight away when the friend joins with a tap at the counter", async () => {
    const maya = await member(cafe);
    const joined = await joinProgram(db, {
      ctx: await ctxOf(cafe),
      consumerId: await newConsumer(),
      source: "tap",
      isVisit: true,
      marketingOptIn: true,
      referralCode: maya.referralCode,
      now: minutes(5),
    });
    expect(joined.card.stamps).toBe(2);
    expect(joined.card.visitCount).toBe(1);
    expect(await referralFor(joined.card.id)).toMatchObject({ status: "rewarded" });
    expect((await cardById(maya.id)).stamps).toBe(2);
  });

  it("counts a staff-mode stamp as the first visit", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    const staff: Actor = { type: "staff", id: "stf_test", name: "Barista" };
    const result = await addStamps(db, {
      cardId: sam.id,
      source: "staff",
      actor: staff,
      enforceCooldown: false,
      now: minutes(30),
    });
    expect(result.ok).toBe(true);
    expect((await cardById(maya.id)).stamps).toBe(2);
  });

  it("keeps the friend bonus out of the daily stamp limit", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    // Default daily maximum is 4 base stamps. The joining welcome stamp counts; the bonus doesn't.
    const results = [];
    for (let i = 1; i <= 4; i++) results.push(await tap(sam.id, minutes(i)));
    expect(results.map((result) => result.ok)).toEqual([true, true, true, false]);
    expect((await cardById(sam.id)).stamps).toBe(5);
  });
});

describe("invites that don't apply", () => {
  it("gives no bonus to someone who is already a member", async () => {
    const maya = await member(cafe);
    const sam = await member(cafe);
    const again = await joinByQr(cafe, maya.referralCode, minutes(1), sam.consumerId);
    expect(again.created).toBe(false);
    expect(again.referred).toBe(false);
    expect(again.card.stamps).toBe(1);
    expect(await referralFor(sam.id)).toBeNull();
  });

  it("gives no bonus to someone who left and comes back", async () => {
    const maya = await member(cafe);
    const sam = await member(cafe);
    await markCardRemoved(db, sam.id, minutes(1));
    const back = await joinByQr(cafe, maya.referralCode, minutes(2), sam.consumerId);
    expect(back.created).toBe(false);
    expect(back.card.removedAt).toBeNull();
    expect(back.card.stamps).toBe(1);
    expect(await referralFor(sam.id)).toBeNull();
  });

  it("ignores a code from another business", async () => {
    const baker = await member(bakery);
    const joined = await joinByQr(cafe, baker.referralCode);
    expect(joined.card.stamps).toBe(1);
    expect(joined.card.source).toBe("qr");
    expect(joined.referred).toBe(false);
    expect(await referralFor(joined.card.id)).toBeNull();
  });

  it("ignores unknown and malformed codes", async () => {
    for (const code of ["ZZZZZZZZ", "<script>", "", null]) {
      const joined = await joinByQr(cafe, code);
      expect(joined.card.stamps).toBe(1);
      expect(joined.referred).toBe(false);
    }
  });

  it("ignores an invite from someone who left the program", async () => {
    const maya = await member(cafe);
    await markCardRemoved(db, maya.id, minutes(1));
    const joined = await joinByQr(cafe, maya.referralCode, minutes(2));
    expect(joined.card.stamps).toBe(1);
    expect(joined.referred).toBe(false);
  });

  it("ignores an invite from a blocked card", async () => {
    const maya = await member(cafe);
    await db.update(cards).set({ blockedAt: T0 }).where(eq(cards.id, maya.id));
    const joined = await joinByQr(cafe, maya.referralCode, minutes(1));
    expect(joined.card.stamps).toBe(1);
    expect(joined.referred).toBe(false);
  });
});

describe("after the friend joined", () => {
  it("doesn't pay an inviter who has since left, and says so", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await markCardRemoved(db, maya.id, minutes(1));
    await tap(sam.id, minutes(10));
    expect((await cardById(maya.id)).stamps).toBe(1);
    expect(await referralFor(sam.id)).toMatchObject({ status: "expired" });
    // The friend keeps their bonus either way.
    expect((await cardById(sam.id)).stamps).toBe(3);
  });

  it("expires when the friend's first visit comes after 60 days", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await tap(sam.id, days(61));
    expect((await cardById(maya.id)).stamps).toBe(1);
    expect(await referralFor(sam.id)).toMatchObject({ status: "expired" });
  });

  it("still pays on day 60", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await tap(sam.id, days(60));
    expect(await referralFor(sam.id)).toMatchObject({ status: "rewarded" });
  });

  it(`pays for at most ${REFERRAL_CAP} friends in 30 days, but every friend keeps their bonus`, async () => {
    const maya = await member(cafe);
    const friends: Card[] = [];
    for (let i = 0; i <= REFERRAL_CAP; i++) friends.push((await joinByQr(cafe, maya.referralCode)).card);
    for (const [i, friend] of friends.entries()) await tap(friend.id, minutes(10 + i));

    expect((await cardById(maya.id)).lifetimeStamps).toBe(1 + REFERRAL_CAP);
    const statuses = await Promise.all(friends.map(async (friend) => (await referralFor(friend.id))?.status));
    expect(statuses.filter((status) => status === "rewarded")).toHaveLength(REFERRAL_CAP);
    expect(statuses.at(-1)).toBe("capped");
    for (const friend of friends) expect((await cardById(friend.id)).lifetimeStamps).toBe(3);

    // A month later the window has moved on and the inviter can be paid again.
    const later = (await joinByQr(cafe, maya.referralCode, days(31))).card;
    await tap(later.id, days(31));
    expect(await referralFor(later.id)).toMatchObject({ status: "rewarded" });
  });

  it("earns the inviter a reward when the bonus fills their card", async () => {
    const maya = await member(cafe);
    await db.update(cards).set({ stamps: 9 }).where(eq(cards.id, maya.id));
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await tap(sam.id, minutes(10));
    const paid = await cardById(maya.id);
    expect(paid.stamps).toBe(0);
    expect(await availableRewards(db, maya.id, minutes(10))).toHaveLength(1);
    expect(paid.currentMessage).toBe("A friend you invited just visited! Your free coffee is ready.");
  });

  it("keeps the amounts promised at sign-up, even after the owner changes or switches off referrals", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await db
      .update(programs)
      .set({ referralsEnabled: false, referralReferrerStamps: 3 })
      .where(eq(programs.businessId, cafe.id));
    try {
      await tap(sam.id, minutes(10));
      expect((await cardById(maya.id)).stamps).toBe(2);
      expect(await referralFor(sam.id)).toMatchObject({ status: "rewarded", referrerStamps: 1 });
    } finally {
      await db
        .update(programs)
        .set({ referralsEnabled: true, referralReferrerStamps: 1 })
        .where(eq(programs.businessId, cafe.id));
    }
  });
});

describe("program settings", () => {
  it("joins as usual while referrals are switched off", async () => {
    const shop = await makeBusiness("Switched Off");
    await db.update(programs).set({ referralsEnabled: false }).where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const joined = await joinByQr(shop, maya.referralCode);
    expect(joined.card.stamps).toBe(1);
    expect(joined.referred).toBe(false);
    const ctx = await ctxOf(shop);
    expect(await referralSummary(db, maya, ctx.program, BASE_URL)).toBeNull();
    expect(await inviteForJoin(db, maya.referralCode, shop.id, null)).toBeNull();
  });

  it("can pay only the inviter, with no head start for the friend", async () => {
    const shop = await makeBusiness("Inviter Only");
    await db
      .update(programs)
      .set({ referralFriendStamps: 0, referralReferrerStamps: 2 })
      .where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const sam = (await joinByQr(shop, maya.referralCode)).card;
    expect(sam.stamps).toBe(1);
    expect((await eventsOf(sam.id)).map((event) => event.type)).toEqual(["join"]);
    await tap(sam.id, minutes(10));
    expect((await cardById(maya.id)).stamps).toBe(3);
  });

  it("can give the friend a head start without paying the inviter", async () => {
    const shop = await makeBusiness("Friend Only");
    await db
      .update(programs)
      .set({ referralFriendStamps: 2, referralReferrerStamps: 0 })
      .where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const sam = (await joinByQr(shop, maya.referralCode)).card;
    expect(sam.stamps).toBe(3);
    await tap(sam.id, minutes(10));
    expect((await cardById(maya.id)).stamps).toBe(1);
    expect(await referralFor(sam.id)).toMatchObject({ status: "rewarded" });
    expect((await eventsOf(maya.id)).map((event) => event.type)).not.toContain("referral_bonus");
  });

  it("never fills a short card on joining", async () => {
    const shop = await makeBusiness("Short Card");
    await db.update(programs).set({ stampsRequired: 2, referralFriendStamps: 3 }).where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const sam = (await joinByQr(shop, maya.referralCode)).card;
    expect(sam.stamps).toBe(1);
    expect(await availableRewards(db, sam.id, T0)).toHaveLength(0);
    // Still a referral, so the inviter is paid at the visit.
    expect(await referralFor(sam.id)).toMatchObject({ status: "pending", friendStamps: 0 });
  });
});

describe("what customers see", () => {
  it("summarizes a card's invite link and how it has done", async () => {
    const maya = await member(cafe);
    const ctx = await ctxOf(cafe);
    const fresh = await referralSummary(db, maya, ctx.program, BASE_URL);
    expect(fresh).toEqual({
      code: maya.referralCode,
      url: `${BASE_URL}/r/${maya.referralCode}`,
      friendStamps: 1,
      friendStartStamps: 2,
      referrerStamps: 1,
      friendsJoined: 0,
      friendsRewarded: 0,
    });

    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await joinByQr(cafe, maya.referralCode);
    await tap(sam.id, minutes(10));
    const after = await referralSummary(db, await cardById(maya.id), ctx.program, BASE_URL);
    expect(after).toMatchObject({ friendsJoined: 2, friendsRewarded: 1 });
  });

  it("offers no invite link on a card that left or is blocked", async () => {
    const ctx = await ctxOf(cafe);
    const left = await member(cafe);
    await markCardRemoved(db, left.id, minutes(1));
    expect(await referralSummary(db, await cardById(left.id), ctx.program, BASE_URL)).toBeNull();
    const blocked = await member(cafe);
    await db.update(cards).set({ blockedAt: T0 }).where(eq(cards.id, blocked.id));
    expect(await referralSummary(db, await cardById(blocked.id), ctx.program, BASE_URL)).toBeNull();
  });

  it("describes the invite on the join page, sharing only a first name", async () => {
    const maya = await member(cafe);
    await db.update(cards).set({ displayName: "Maya Tanaka" }).where(eq(cards.id, maya.id));
    const invite = await inviteForJoin(db, maya.referralCode, cafe.id, null);
    expect(invite).toEqual({ code: maya.referralCode, inviterName: "Maya", startStamps: 2, bonusStamps: 1 });
    // Not for another business, and not on the inviter's own phone.
    expect(await inviteForJoin(db, maya.referralCode, bakery.id, null)).toBeNull();
    expect(await inviteForJoin(db, maya.referralCode, cafe.id, maya.consumerId)).toBeNull();
  });
});

describe("deleting data", () => {
  it("removes an inviter's referrals with them, and the friend keeps their card", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await deleteConsumerData(db, maya.consumerId);
    expect(await referralFor(sam.id)).toBeNull();
    const kept = await cardById(sam.id);
    expect(kept.stamps).toBe(2);
    expect((await tap(sam.id, minutes(10))).ok).toBe(true);
  });

  it("removes a friend's referral when the friend deletes their data", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await deleteConsumerData(db, sam.consumerId);
    const left = await db.select().from(referrals).where(eq(referrals.referrerCardId, maya.id));
    expect(left).toHaveLength(0);
    expect(await db.select().from(rewards).where(eq(rewards.cardId, sam.id))).toHaveLength(0);
  });
});

describe("fixes from review", () => {
  const staff: Actor = { type: "staff", id: "stf_test", name: "Barista" };

  it("can't reset the monthly cap by deleting paid friends' data", async () => {
    const maya = await member(cafe);
    const friends: Card[] = [];
    for (let i = 0; i < REFERRAL_CAP; i++) friends.push((await joinByQr(cafe, maya.referralCode)).card);
    for (const [i, friend] of friends.entries()) await tap(friend.id, minutes(10 + i));
    // Every paid friend deletes everything: their referral rows go with them.
    for (const friend of friends) await deleteConsumerData(db, friend.consumerId);
    const next = (await joinByQr(cafe, maya.referralCode, minutes(30))).card;
    await tap(next.id, minutes(31));
    expect(await referralFor(next.id)).toMatchObject({ status: "capped" });
    expect((await cardById(maya.id)).lifetimeStamps).toBe(1 + REFERRAL_CAP);
    const ctx = await ctxOf(cafe);
    expect((await referralStats(db, await cardById(maya.id), ctx.program))?.friendsRewarded).toBe(REFERRAL_CAP);
  });

  it("takes the inviter's stamp back when staff undo the visit that paid it", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    const stamped = await addStamps(db, { cardId: sam.id, source: "staff", actor: staff, enforceCooldown: false, now: minutes(5) });
    if (!stamped.ok) throw new Error("stamp failed");
    expect((await cardById(maya.id)).stamps).toBe(2);

    const undone = await undoEvent(db, { businessId: cafe.id, eventId: stamped.eventId, actor: staff, now: minutes(6) });
    expect(undone.ok).toBe(true);
    const back = await cardById(maya.id);
    expect(back.stamps).toBe(1);
    expect(back.lifetimeStamps).toBe(1);
    expect(back.currentMessage).toBe("Your card was updated. You're at 1/10.");
    expect(await referralFor(sam.id)).toMatchObject({ status: "pending", settledAt: null });
    const ctx = await ctxOf(cafe);
    expect((await referralStats(db, back, ctx.program))?.friendsRewarded).toBe(0);

    // Sam's real first visit pays Maya after all.
    await tap(sam.id, minutes(65));
    expect((await cardById(maya.id)).stamps).toBe(2);
    expect(await referralFor(sam.id)).toMatchObject({ status: "rewarded" });
  });

  it("voids the reward an undone payout completed", async () => {
    const maya = await member(cafe);
    await db.update(cards).set({ stamps: 9 }).where(eq(cards.id, maya.id));
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    const stamped = await addStamps(db, { cardId: sam.id, source: "staff", actor: staff, enforceCooldown: false, now: minutes(5) });
    if (!stamped.ok) throw new Error("stamp failed");
    expect(await availableRewards(db, maya.id, minutes(5))).toHaveLength(1);
    await undoEvent(db, { businessId: cafe.id, eventId: stamped.eventId, actor: staff, now: minutes(6) });
    expect(await availableRewards(db, maya.id, minutes(6))).toHaveLength(0);
    expect((await cardById(maya.id)).stamps).toBe(9);
  });

  it("leaves other referrals alone when an unrelated stamp is undone", async () => {
    const maya = await member(cafe);
    const sam = (await joinByQr(cafe, maya.referralCode)).card;
    await tap(sam.id, minutes(5));
    const second = await addStamps(db, { cardId: sam.id, source: "staff", actor: staff, enforceCooldown: false, now: minutes(7) });
    if (!second.ok) throw new Error("stamp failed");
    await undoEvent(db, { businessId: cafe.id, eventId: second.eventId, actor: staff, now: minutes(8) });
    expect((await cardById(maya.id)).stamps).toBe(2);
    expect(await referralFor(sam.id)).toMatchObject({ status: "rewarded" });
  });

  it("doesn't promise the bonus to someone who left and comes back", async () => {
    const maya = await member(cafe);
    const sam = await member(cafe);
    await markCardRemoved(db, sam.id, minutes(1));
    expect(await inviteForJoin(db, maya.referralCode, cafe.id, sam.consumerId)).toBeNull();
  });

  it("doesn't mention a friend's bonus when none was given", async () => {
    const shop = await makeBusiness("No Friend Bonus");
    await db
      .update(programs)
      .set({ referralFriendStamps: 0, referralReferrerStamps: 1 })
      .where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const sam = (await joinByQr(shop, maya.referralCode)).card;
    expect(sam.currentMessage).not.toContain("friend's bonus");
    expect(sam.currentMessage).toContain("1/10");
  });

  it("doesn't count a payout of 0 stamps as a bonus earned", async () => {
    const shop = await makeBusiness("Friend Bonus Only");
    await db
      .update(programs)
      .set({ referralFriendStamps: 1, referralReferrerStamps: 0 })
      .where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const sam = (await joinByQr(shop, maya.referralCode)).card;
    await tap(sam.id, minutes(5));
    const ctx = await ctxOf(shop);
    expect(await referralStats(db, await cardById(maya.id), ctx.program)).toMatchObject({
      friendsJoined: 1,
      friendsRewarded: 0,
    });
  });

  it("offers no invite at all when the bonus can't fit and the inviter gets nothing", async () => {
    const shop = await makeBusiness("Nothing To Give");
    await db
      .update(programs)
      .set({ stampsRequired: 2, referralFriendStamps: 3, referralReferrerStamps: 0 })
      .where(eq(programs.businessId, shop.id));
    const maya = await member(shop);
    const ctx = await ctxOf(shop);
    expect(await referralSummary(db, maya, ctx.program, BASE_URL)).toBeNull();
    expect(await inviteForJoin(db, maya.referralCode, shop.id, null)).toBeNull();
    const joined = await joinByQr(shop, maya.referralCode);
    expect(joined.referred).toBe(false);
    expect(joined.card.source).toBe("qr");
  });
});
