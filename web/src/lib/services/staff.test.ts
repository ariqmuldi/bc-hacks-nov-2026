import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { auditLog, businesses, cards, users } from "@/lib/db/schema";
import type { Business } from "@/lib/db/schema";
import { DAY_MS, MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { actorLabel, actorNames, countActivity, exportActivityCsv } from "./activity";
import type { ProgramContext } from "./automations";
import { createBusiness, createStaffMember, findStaffByPin } from "./businesses";
import { addStamps, joinProgram, loadProgramContext, redeemReward, registerDevice, undoEvent } from "./cards";
import { createOffer, endOffer, listBusinessOffers } from "./offers";
import {
  addManager,
  addTapKey,
  changeStaffPin,
  findCardByScanCode,
  countAuditLog,
  listAuditLog,
  listManagers,
  listTapKeys,
  removeManager,
  searchCards,
  setStaffActive,
  setTapKeyActive,
  shiftActivity,
  staffCustomerView,
  updateTapKey,
} from "./staff";
import { verifyTap } from "./taps";

const owner: Actor = { type: "user", id: "usr_owner", name: "Olive Owner" };
const T0 = new Date("2026-11-18T20:00:00.000Z"); // noon in Vancouver
const minutes = (n: number) => new Date(T0.getTime() + n * MINUTE_MS);

let db: Db;
let business: Business;
let ctx: ProgramContext;
let maya: Actor;

async function member(name: string | null, phone: string | null = null) {
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const joined = await joinProgram(db, {
    ctx,
    consumerId,
    source: "tap",
    isVisit: true,
    marketingOptIn: true,
    displayName: name,
    now: T0,
  });
  if (phone) await db.update(cards).set({ phone }).where(eq(cards.id, joined.card.id));
  return joined.card;
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "usr_owner", email: "owner@example.com", name: "Olive Owner", passwordHash: "x" },
    { id: "usr_other", email: "sam@example.com", name: "Sam Manager", passwordHash: "x" },
  ]);
  business = await createBusiness(db, {
    ownerUserId: "usr_owner",
    name: "Counter Test Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: null,
    longitude: null,
    now: T0,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, business.id));
  const loaded = await loadProgramContext(db, business.id);
  if (!loaded) throw new Error("missing context");
  ctx = loaded;
  business = loaded.business;
  const created = await createStaffMember(db, { businessId: business.id, name: "Maya", pin: "1234", actor: owner, now: T0 });
  if (!created.ok) throw new Error("staff setup failed");
  maya = { type: "staff", id: created.staff.id, name: "Maya" };
});

describe("finding customers at the counter", () => {
  it("finds a card by scanned code, typed code, name and phone, but never another business's card", async () => {
    const card = await member("Priya K.", "604-555-0199");
    await member("Priyanka S.");

    expect((await findCardByScanCode(db, business.id, card.scanCode.toLowerCase()))?.id).toBe(card.id);
    expect((await findCardByScanCode(db, business.id, card.scanCode.slice(3).replace("-", "")))?.id).toBe(card.id);
    expect(await findCardByScanCode(db, "biz_someone_else", card.scanCode)).toBeNull();

    const byName = await searchCards(db, business.id, "priy");
    expect(byName.map((found) => found.displayName).sort()).toEqual(["Priya K.", "Priyanka S."]);
    const byPhone = await searchCards(db, business.id, "5550199");
    expect(byPhone.map((found) => found.id)).toEqual([card.id]);
    const byCode = await searchCards(db, business.id, card.scanCode);
    expect(byCode[0].id).toBe(card.id);
    expect(await searchCards(db, business.id, "p")).toEqual([]);
    expect(await searchCards(db, "biz_someone_else", "priya")).toEqual([]);
  });

  it("shows rewards and the offer that will apply next", async () => {
    const card = await member("Theo W.");
    const offer = await createOffer(db, {
      businessId: business.id,
      title: "Double stamps week",
      description: "Earn 2 stamps on every visit.",
      kind: "double_stamps",
      value: 0,
      startsAt: T0,
      endsAt: new Date(T0.getTime() + 7 * DAY_MS),
      limitPerCard: 1,
      actor: owner,
      now: T0,
    });
    const before = await staffCustomerView(db, ctx, card, minutes(1));
    expect(before).toMatchObject({ name: "Theo W.", stamps: 1, stampsRequired: 10, rewards: [] });
    expect(before.offer).toEqual({
      title: "Double stamps week",
      description: "Earn 2 stamps on every visit.",
      changesStamps: true,
    });

    const stamped = await addStamps(db, {
      cardId: card.id,
      source: "staff",
      quantity: 2,
      actor: maya,
      enforceCooldown: false,
      now: minutes(2),
    });
    expect(stamped.ok && stamped.earned).toBe(4);
    const listed = await listBusinessOffers(db, business.id, minutes(3));
    expect(listed.find((row) => row.offer.id === offer.id)).toMatchObject({ status: "active", used: 1 });

    // Used up for this customer, so the next stamp is a plain one.
    if (!stamped.ok) return;
    const after = await staffCustomerView(db, ctx, stamped.card, minutes(3));
    expect(after.offer).toBeNull();
    expect(after.stamps).toBe(5);

    expect(await endOffer(db, { businessId: business.id, offerId: offer.id, actor: owner, now: minutes(4) })).toBe(true);
    expect(await endOffer(db, { businessId: business.id, offerId: offer.id, actor: owner, now: minutes(5) })).toBe(false);
    const ended = await listBusinessOffers(db, business.id, minutes(6));
    expect(ended.find((row) => row.offer.id === offer.id)?.status).toBe("ended");
  });
});

describe("shift activity", () => {
  it("lists only this person's counter actions and allows undo for 10 minutes", async () => {
    const card = await member("Hana B.");
    const mine = await addStamps(db, { cardId: card.id, source: "staff", actor: maya, enforceCooldown: false, now: minutes(20) });
    await addStamps(db, { cardId: card.id, source: "staff", actor: owner, enforceCooldown: false, now: minutes(21) });
    await addStamps(db, { cardId: card.id, source: "tap", enforceCooldown: false, now: minutes(22) });
    if (!mine.ok) throw new Error("stamp failed");

    const soon = await shiftActivity(db, business, maya, minutes(25));
    const item = soon.find((entry) => entry.eventId === mine.eventId);
    expect(item).toMatchObject({ customer: "Hana B.", type: "stamp", title: "+1 stamp", canUndo: true, undone: false });
    expect(soon.every((entry) => entry.customer !== "Hana B." || entry.eventId === mine.eventId)).toBe(true);

    const later = await shiftActivity(db, business, maya, minutes(31));
    expect(later.find((entry) => entry.eventId === mine.eventId)?.canUndo).toBe(false);

    const undone = await undoEvent(db, { businessId: business.id, eventId: mine.eventId, actor: maya, now: minutes(26) });
    expect(undone.ok).toBe(true);
    const after = await shiftActivity(db, business, maya, minutes(27));
    expect(after.find((entry) => entry.eventId === mine.eventId)).toMatchObject({ undone: true, canUndo: false });

    expect(await shiftActivity(db, business, maya, new Date(T0.getTime() + 2 * DAY_MS))).toEqual([]);
    expect((await shiftActivity(db, business, owner, minutes(25))).map((entry) => entry.customer)).toContain("Hana B.");
  });

  it("includes redemptions", async () => {
    const card = await member("Ravi D.");
    await db.update(cards).set({ stamps: 9 }).where(eq(cards.id, card.id));
    const filled = await addStamps(db, { cardId: card.id, source: "staff", actor: maya, enforceCooldown: false, now: minutes(40) });
    expect(filled.ok && filled.rewardsEarned).toBe(1);
    const view = await staffCustomerView(db, ctx, card, minutes(41));
    expect(view.rewards).toHaveLength(1);
    const redeemed = await redeemReward(db, {
      cardId: card.id,
      rewardId: view.rewards[0].id,
      source: "staff",
      actor: maya,
      now: minutes(42),
    });
    expect(redeemed.ok).toBe(true);
    const list = await shiftActivity(db, business, maya, minutes(43));
    expect(list[0]).toMatchObject({ customer: "Ravi D.", type: "redeem", title: "Redeemed a reward", canUndo: true });
  });
});

describe("team", () => {
  it("changes a PIN, keeps PINs unique, and deactivating blocks sign-in", async () => {
    const jordan = await createStaffMember(db, { businessId: business.id, name: "Jordan", pin: "2468", actor: owner, now: T0 });
    if (!jordan.ok) throw new Error("setup failed");
    const base = { businessId: business.id, staffId: jordan.staff.id, actor: owner, now: minutes(1) };

    expect(await changeStaffPin(db, { ...base, pin: "1234" })).toEqual({ ok: false, reason: "pin_taken" });
    expect(await changeStaffPin(db, { ...base, pin: "12" })).toEqual({ ok: false, reason: "invalid_pin" });
    expect(await changeStaffPin(db, { ...base, staffId: "stf_missing", pin: "9999" })).toEqual({ ok: false, reason: "not_found" });
    expect(await changeStaffPin(db, { ...base, pin: "2468" })).toEqual({ ok: true });
    expect(await changeStaffPin(db, { ...base, pin: "8642" })).toEqual({ ok: true });
    expect(await findStaffByPin(db, business.id, "2468")).toBeNull();
    expect((await findStaffByPin(db, business.id, "8642"))?.name).toBe("Jordan");

    expect(await setStaffActive(db, { ...base, active: false })).toBe(true);
    expect(await findStaffByPin(db, business.id, "8642")).toBeNull();
    expect(await setStaffActive(db, { ...base, active: true })).toBe(true);
    expect((await findStaffByPin(db, business.id, "8642"))?.name).toBe("Jordan");
    expect(await setStaffActive(db, { ...base, businessId: "biz_someone_else", active: false })).toBe(false);
  });

  it("adds an existing user as a manager and never removes an owner", async () => {
    const base = { businessId: business.id, actor: owner, now: minutes(2) };
    expect(await addManager(db, { ...base, email: "nobody@example.com" })).toEqual({ ok: false, reason: "no_user" });
    expect(await addManager(db, { ...base, email: " Sam@Example.com " })).toEqual({ ok: true, name: "Sam Manager" });
    expect(await addManager(db, { ...base, email: "sam@example.com" })).toEqual({ ok: false, reason: "already_member" });
    expect((await listManagers(db, business.id)).map((entry) => [entry.name, entry.role])).toEqual([
      ["Olive Owner", "owner"],
      ["Sam Manager", "manager"],
    ]);
    expect(await removeManager(db, { ...base, userId: "usr_owner" })).toBe(false);
    expect(await removeManager(db, { ...base, userId: "usr_other" })).toBe(true);
    expect(await listManagers(db, business.id)).toHaveLength(1);
  });
});

describe("tap keys", () => {
  it("creates, renames, assigns and switches off a key, and a switched-off key rejects taps", async () => {
    const secure = await addTapKey(db, { businessId: business.id, name: "Bar tag", mode: "secure", actor: owner, now: T0 });
    expect(secure.sdmMetaKey).toMatch(/^[0-9A-F]{32}$/);
    expect(secure.sdmFileKey).toMatch(/^[0-9A-F]{32}$/);
    expect(secure.sdmMetaKey).not.toBe(secure.sdmFileKey);

    const plain = await addTapKey(db, { businessId: business.id, name: "Window", mode: "static", actor: owner, now: T0 });
    const base = { businessId: business.id, tapKeyId: plain.id, actor: owner, now: minutes(1) };
    expect(await updateTapKey(db, { ...base, name: "  Walk-up window " })).toBe(true);
    expect(await updateTapKey(db, { ...base, staffId: maya.id })).toBe(true);
    expect(await updateTapKey(db, { ...base, staffId: "stf_from_elsewhere" })).toBe(false);
    expect(await updateTapKey(db, { ...base, businessId: "biz_someone_else", name: "Hijacked" })).toBe(false);

    const listed = await listTapKeys(db, business.id);
    expect(listed.find((key) => key.id === plain.id)).toMatchObject({ name: "Walk-up window", staffName: "Maya", active: true });

    expect((await verifyTap(db, plain.publicId, {}, minutes(2))).ok).toBe(true);
    expect(await setTapKeyActive(db, { ...base, active: false })).toBe(true);
    expect(await verifyTap(db, plain.publicId, {}, minutes(3))).toEqual({ ok: false, reason: "inactive_key" });
    expect(await setTapKeyActive(db, { ...base, active: true })).toBe(true);
    expect((await verifyTap(db, plain.publicId, {}, minutes(4))).ok).toBe(true);
  });

  it("logs every change with who made it", async () => {
    const entries = await listAuditLog(db, business.id);
    const actions = new Set(entries.map((entry) => entry.action));
    for (const action of ["tap_key.create", "tap_key.update", "tap_key.deactivate", "staff.pin", "team.add_manager", "offer.create", "offer.end"]) {
      expect(actions, action).toContain(action);
    }
    expect(entries.every((entry) => entry.actorName === "Olive Owner" || entry.actorName === "Maya")).toBe(true);
    const all = await db.select().from(auditLog).where(eq(auditLog.businessId, "biz_someone_else"));
    expect(all).toHaveLength(0);
  });

  it("pages the audit log newest first", async () => {
    const total = await countAuditLog(db, business.id);
    const everything = await listAuditLog(db, business.id, 1000);
    expect(total).toBe(everything.length);
    expect(total).toBeGreaterThan(2);

    const first = await listAuditLog(db, business.id, 2, 0);
    const second = await listAuditLog(db, business.id, 2, 2);
    expect(first.map((entry) => entry.id)).toEqual(everything.slice(0, 2).map((entry) => entry.id));
    expect(second.map((entry) => entry.id)).toEqual(everything.slice(2, 4).map((entry) => entry.id));
    expect(await countAuditLog(db, "biz_someone_else")).toBe(0);
  });
});

describe("activity export", () => {
  it("counts events, names who did them, and writes one CSV row per event", async () => {
    const total = await countActivity(db, business);
    const stamps = await countActivity(db, business, ["stamp"]);
    expect(stamps).toBeGreaterThan(0);
    expect(total).toBeGreaterThan(stamps);

    const names = await actorNames(db, business.id);
    expect(actorLabel({ staffId: maya.id, userId: null, tapKeyId: null, source: "staff" }, names)).toBe("Maya (staff)");
    expect(actorLabel({ staffId: null, userId: "usr_owner", tapKeyId: null, source: "dashboard" }, names)).toBe("Olive Owner");
    expect(actorLabel({ staffId: null, userId: null, tapKeyId: null, source: "app" }, names)).toBe("Loop app");

    let csv = "";
    for await (const chunk of exportActivityCsv(db, business)) csv += chunk;
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      "Time (UTC),Local time,Event,Details,Customer,Card code,Stamps,Order amount,How,Who,Reason,Undone",
    );
    expect(lines).toHaveLength(total + 1);
    expect(lines.some((line) => line.includes(",Stamp,") && line.includes("Maya (staff)"))).toBe(true);
    expect(lines.some((line) => line.endsWith(",yes"))).toBe(true);
    // Newest first.
    const times = lines.slice(1).map((line) => line.slice(0, 24));
    expect([...times].sort().reverse()).toEqual(times);
  });
});
