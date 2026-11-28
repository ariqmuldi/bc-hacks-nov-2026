import "server-only";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/lib/db/client";
import { cards, events, tapCodes, tapKeys, tapSessions } from "@/lib/db/schema";
import type { TapKey } from "@/lib/db/schema";
import { verifySun } from "@/lib/domain/sun";
import { newId, randomToken } from "@/lib/ids";
import { MINUTE_MS } from "@/lib/time";

/** How long a code on the counter display stays valid. */
export const TAP_CODE_TTL_SECONDS = 60;
/** A code this close to expiry is replaced, so nobody scans one that dies mid-scan. */
const TAP_CODE_REFRESH_SECONDS = 15;
/** How long a customer has to finish joining or choosing after a verified tap. */
export const TAP_SESSION_MINUTES = 5;

export type TapParams = { k?: string | null; e?: string | null; c?: string | null };
export type TapProofKind = "code" | "sun" | "static";

export type TapFailure =
  | "unknown_key"
  | "inactive_key"
  | "invalid_code"
  | "expired_code"
  | "used_code"
  | "replayed"
  | "bad_signature"
  | "proof_required";

export type VerifiedTap = { ok: true; tapKey: TapKey; proof: TapProofKind } | { ok: false; reason: TapFailure };

export function newTapKeyPublicId(): string {
  return `k_${randomToken(9)}`;
}

/**
 * Checks that a tap really happened at the counter (SEC-01):
 *   - `k`: a single-use code from the counter display's rotating QR
 *   - `e` + `c`: an NTAG 424 DNA secure tag, whose counter must keep rising
 *   - neither: accepted only for keys set up as plain (copyable) stickers
 * A valid proof is consumed here, so the same link can't be used twice.
 */
export async function verifyTap(db: Db, publicId: string, params: TapParams, now: Date): Promise<VerifiedTap> {
  const [tapKey] = await db.select().from(tapKeys).where(eq(tapKeys.publicId, publicId)).limit(1);
  if (!tapKey) return { ok: false, reason: "unknown_key" };
  if (!tapKey.active) return { ok: false, reason: "inactive_key" };

  let proof: TapProofKind;
  if (params.k) {
    const [used] = await db
      .update(tapCodes)
      .set({ usedAt: now })
      .where(
        and(
          eq(tapCodes.code, params.k),
          eq(tapCodes.tapKeyId, tapKey.id),
          isNull(tapCodes.usedAt),
          gt(tapCodes.expiresAt, now),
        ),
      )
      .returning();
    if (!used) {
      const [existing] = await db.select().from(tapCodes).where(eq(tapCodes.code, params.k)).limit(1);
      if (!existing || existing.tapKeyId !== tapKey.id) return { ok: false, reason: "invalid_code" };
      return { ok: false, reason: existing.usedAt ? "used_code" : "expired_code" };
    }
    proof = "code";
  } else if (params.e && params.c) {
    if (!tapKey.sdmMetaKey || !tapKey.sdmFileKey) return { ok: false, reason: "bad_signature" };
    const sun = verifySun({ metaKeyHex: tapKey.sdmMetaKey, fileKeyHex: tapKey.sdmFileKey }, params.e, params.c);
    if (!sun.ok) return { ok: false, reason: "bad_signature" };
    if (tapKey.tagUid && tapKey.tagUid !== sun.uid) return { ok: false, reason: "bad_signature" };
    // Only move forward: a counter we've already seen means the link was copied or replayed.
    const [advanced] = await db
      .update(tapKeys)
      .set({ lastCounter: sun.counter, tagUid: sun.uid })
      .where(and(eq(tapKeys.id, tapKey.id), lt(tapKeys.lastCounter, sun.counter)))
      .returning({ id: tapKeys.id });
    if (!advanced) return { ok: false, reason: "replayed" };
    proof = "sun";
  } else {
    if (tapKey.mode !== "static") return { ok: false, reason: "proof_required" };
    proof = "static";
  }

  await db
    .update(tapKeys)
    .set({ lastUsedAt: now, tapCount: sql`${tapKeys.tapCount} + 1` })
    .where(eq(tapKeys.id, tapKey.id));
  return { ok: true, tapKey, proof };
}

export async function openTapSession(db: DbOrTx, tapKey: TapKey, proof: TapProofKind, now: Date): Promise<string> {
  const id = `ts_${randomToken(18)}`;
  await db.insert(tapSessions).values({
    id,
    tapKeyId: tapKey.id,
    businessId: tapKey.businessId,
    proof,
    createdAt: now,
    expiresAt: new Date(now.getTime() + TAP_SESSION_MINUTES * MINUTE_MS),
  });
  return id;
}

export type TapSession = { id: string; tapKeyId: string; businessId: string; proof: TapProofKind };

/** Looks at an open session without using it up. */
export async function peekTapSession(db: DbOrTx, sessionId: string, now: Date): Promise<TapSession | null> {
  const [session] = await db
    .select()
    .from(tapSessions)
    .where(and(eq(tapSessions.id, sessionId), isNull(tapSessions.completedAt), gt(tapSessions.expiresAt, now)))
    .limit(1);
  return session ?? null;
}

/** Uses a session exactly once. Returns null when it's unknown, expired or already used. */
export async function consumeTapSession(db: DbOrTx, sessionId: string, now: Date): Promise<TapSession | null> {
  const [session] = await db
    .update(tapSessions)
    .set({ completedAt: now })
    .where(and(eq(tapSessions.id, sessionId), isNull(tapSessions.completedAt), gt(tapSessions.expiresAt, now)))
    .returning();
  return session ?? null;
}

/** The code the counter display should show right now, creating a fresh one when needed. */
export async function currentDisplayCode(
  db: Db,
  tapKey: TapKey,
  now: Date,
): Promise<{ code: string; expiresAt: Date }> {
  const [existing] = await db
    .select()
    .from(tapCodes)
    .where(
      and(
        eq(tapCodes.tapKeyId, tapKey.id),
        isNull(tapCodes.usedAt),
        gt(tapCodes.expiresAt, new Date(now.getTime() + TAP_CODE_REFRESH_SECONDS * 1000)),
      ),
    )
    .orderBy(desc(tapCodes.createdAt))
    .limit(1);
  if (existing) return { code: existing.code, expiresAt: existing.expiresAt };
  const code = randomToken(12);
  const expiresAt = new Date(now.getTime() + TAP_CODE_TTL_SECONDS * 1000);
  await db.insert(tapCodes).values({ code, tapKeyId: tapKey.id, createdAt: now, expiresAt });
  return { code, expiresAt };
}

export type LastTap = {
  eventId: string;
  type: "join" | "stamp" | "redeem";
  customer: string | null;
  stamps: number;
  at: Date;
};

/** The most recent thing that happened through this tap key, for the counter display. */
export async function lastTapForKey(db: DbOrTx, tapKeyId: string): Promise<LastTap | null> {
  const [row] = await db
    .select({
      eventId: events.id,
      type: events.type,
      customer: cards.displayName,
      stamps: cards.stamps,
      at: events.createdAt,
    })
    .from(events)
    .innerJoin(cards, eq(cards.id, events.cardId))
    .where(and(eq(events.tapKeyId, tapKeyId), sql`${events.type} in ('join', 'stamp', 'redeem')`))
    .orderBy(desc(events.createdAt))
    .limit(1);
  if (!row) return null;
  return { ...row, type: row.type as LastTap["type"] };
}

export async function createTapKey(
  db: DbOrTx,
  input: { businessId: string; name: string; mode: "static" | "secure"; now: Date },
): Promise<TapKey> {
  const secure = input.mode === "secure";
  const [tapKey] = await db
    .insert(tapKeys)
    .values({
      id: newId("tk"),
      businessId: input.businessId,
      publicId: newTapKeyPublicId(),
      name: input.name,
      mode: input.mode,
      // Fresh random AES-128 keys to program into the NTAG 424 DNA tag.
      sdmMetaKey: secure ? randomHexKey() : null,
      sdmFileKey: secure ? randomHexKey() : null,
      createdAt: input.now,
    })
    .returning();
  return tapKey;
}

function randomHexKey(): string {
  return Buffer.from(randomToken(16), "base64url").subarray(0, 16).toString("hex").toUpperCase();
}
