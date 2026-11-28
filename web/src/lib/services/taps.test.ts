import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, tapKeys, users } from "@/lib/db/schema";
import type { Business } from "@/lib/db/schema";
import { computeSdmMac } from "@/lib/domain/sun";
import { MINUTE_MS } from "@/lib/time";
import { createTestDb } from "@/test/db";
import { createBusiness, createStaffMember, findStaffByPin } from "./businesses";
import { consumeRateLimit } from "./rate-limit";
import {
  consumeTapSession,
  createTapKey,
  currentDisplayCode,
  openTapSession,
  peekTapSession,
  verifyTap,
} from "./taps";

const T0 = new Date("2026-11-18T20:00:00.000Z");
const seconds = (n: number) => new Date(T0.getTime() + n * 1000);

let db: Db;
let business: Business;

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_t", email: "taps@example.com", name: "Owner", passwordHash: "x" });
  business = await createBusiness(db, {
    ownerUserId: "usr_t",
    name: "Tap Test Café",
    category: "coffee",
    address: "",
    city: "",
    latitude: null,
    longitude: null,
    now: T0,
  });
});

describe("counter display codes", () => {
  it("accepts a code once, then reports it as used", async () => {
    const [key] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, business.id));
    const { code } = await currentDisplayCode(db, key, T0);
    // Asking again before it is used returns the same code, so the QR doesn't flicker.
    expect((await currentDisplayCode(db, key, seconds(5))).code).toBe(code);

    const first = await verifyTap(db, key.publicId, { k: code }, seconds(10));
    expect(first).toMatchObject({ ok: true, proof: "code" });
    const replay = await verifyTap(db, key.publicId, { k: code }, seconds(11));
    expect(replay).toEqual({ ok: false, reason: "used_code" });

    // The display moves on to a fresh code right after a use.
    expect((await currentDisplayCode(db, key, seconds(12))).code).not.toBe(code);
  });

  it("rejects expired codes, unknown codes and codes from another key", async () => {
    const [key] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, business.id));
    const other = await createTapKey(db, { businessId: business.id, name: "Second counter", mode: "static", now: T0 });
    const { code } = await currentDisplayCode(db, key, seconds(100));
    expect(await verifyTap(db, key.publicId, { k: code }, seconds(100 + 61))).toEqual({ ok: false, reason: "expired_code" });
    expect(await verifyTap(db, key.publicId, { k: "not-a-code" }, seconds(101))).toEqual({ ok: false, reason: "invalid_code" });
    const fresh = await currentDisplayCode(db, key, seconds(200));
    expect(await verifyTap(db, other.publicId, { k: fresh.code }, seconds(201))).toEqual({ ok: false, reason: "invalid_code" });
  });
});

describe("tap keys", () => {
  it("accepts plain taps only on plain keys, and nothing on inactive or unknown keys", async () => {
    const plain = await createTapKey(db, { businessId: business.id, name: "Sticker", mode: "static", now: T0 });
    const secure = await createTapKey(db, { businessId: business.id, name: "Secure tag", mode: "secure", now: T0 });
    expect(await verifyTap(db, plain.publicId, {}, T0)).toMatchObject({ ok: true, proof: "static" });
    expect(await verifyTap(db, secure.publicId, {}, T0)).toEqual({ ok: false, reason: "proof_required" });
    expect(await verifyTap(db, "k_missing", {}, T0)).toEqual({ ok: false, reason: "unknown_key" });

    await db.update(tapKeys).set({ active: false }).where(eq(tapKeys.id, plain.id));
    expect(await verifyTap(db, plain.publicId, {}, T0)).toEqual({ ok: false, reason: "inactive_key" });
    const [counted] = await db.select().from(tapKeys).where(eq(tapKeys.id, plain.id));
    expect(counted.tapCount).toBe(1);
  });

  it("verifies a secure tag's signature and refuses a replayed counter", async () => {
    const zero = "00000000000000000000000000000000";
    const secure = await createTapKey(db, { businessId: business.id, name: "NTAG 424", mode: "secure", now: T0 });
    await db.update(tapKeys).set({ sdmMetaKey: zero, sdmFileKey: zero }).where(eq(tapKeys.id, secure.id));
    // The worked example from NXP AN12196: UID 04DE5F1EACC040, tap counter 61.
    const e = "EF963FF7828658A599F3041510671E88";
    const c = "94EED9EE65337086";
    expect(computeSdmMac(zero, "04DE5F1EACC040", 61)).toBe(c);

    expect(await verifyTap(db, secure.publicId, { e, c: "94EED9EE65337087" }, T0)).toEqual({
      ok: false,
      reason: "bad_signature",
    });
    expect(await verifyTap(db, secure.publicId, { e, c }, T0)).toMatchObject({ ok: true, proof: "sun" });
    // The same link again is a copy of an old tap.
    expect(await verifyTap(db, secure.publicId, { e, c }, seconds(5))).toEqual({ ok: false, reason: "replayed" });
    const [stored] = await db.select().from(tapKeys).where(eq(tapKeys.id, secure.id));
    expect(stored.lastCounter).toBe(61);
    expect(stored.tagUid).toBe("04DE5F1EACC040");
  });
});

describe("tap sessions", () => {
  it("can be used once and expires after five minutes", async () => {
    const [key] = await db.select().from(tapKeys).where(eq(tapKeys.businessId, business.id));
    const id = await openTapSession(db, key, "code", T0);
    expect(await peekTapSession(db, id, seconds(30))).toMatchObject({ id, businessId: business.id });
    expect(await consumeTapSession(db, id, seconds(40))).toMatchObject({ id });
    expect(await consumeTapSession(db, id, seconds(41))).toBeNull();

    const stale = await openTapSession(db, key, "static", T0);
    expect(await consumeTapSession(db, stale, new Date(T0.getTime() + 6 * MINUTE_MS))).toBeNull();
  });
});

describe("staff PINs and rate limits", () => {
  const actor = { type: "user" as const, id: "usr_t", name: "Owner" };

  it("looks staff up by PIN within one business only", async () => {
    const created = await createStaffMember(db, { businessId: business.id, name: "Maya", pin: "4821", actor, now: T0 });
    expect(created.ok).toBe(true);
    expect(await createStaffMember(db, { businessId: business.id, name: "Dup", pin: "4821", actor, now: T0 })).toEqual({
      ok: false,
      reason: "pin_taken",
    });
    expect(await createStaffMember(db, { businessId: business.id, name: "Bad", pin: "12", actor, now: T0 })).toEqual({
      ok: false,
      reason: "invalid_pin",
    });
    expect((await findStaffByPin(db, business.id, "4821"))?.name).toBe("Maya");
    expect(await findStaffByPin(db, business.id, "0000")).toBeNull();
    const [otherBusiness] = await db.select().from(businesses).where(eq(businesses.id, business.id));
    expect(await findStaffByPin(db, `${otherBusiness.id}_other`, "4821")).toBeNull();
  });

  it("blocks after the limit and resets when the window ends", async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect((await consumeRateLimit(db, "pin:test", 3, 60, seconds(attempt))).allowed).toBe(true);
    }
    const blocked = await consumeRateLimit(db, "pin:test", 3, 60, seconds(10));
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(51);
    expect((await consumeRateLimit(db, "pin:test", 3, 60, seconds(62))).allowed).toBe(true);
  });
});
