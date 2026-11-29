import "server-only";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import type { Db, DbOrTx } from "@/lib/db/client";
import { cards, events, walletRegistrations } from "@/lib/db/schema";
import type { Card } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { markCardRemoved } from "@/lib/services/cards";

// The server half of Apple's PassKit web service: Wallet calls these when a pass is
// added, deleted, or told (by a push) that it has changed. Routes live under
// /api/wallet/v1 and stay thin; the logic is here so it can be tested.

function tokensMatch(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The token from `Authorization: ApplePass <token>`, or null. */
export function applePassToken(request: Request): string | null {
  const match = /^ApplePass\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

/** The card a pass belongs to, when the serial exists and the pass's own token matches. */
export async function cardForPass(db: DbOrTx, serial: string, token: string | null): Promise<Card | null> {
  if (!token) return null;
  const [card] = await db.select().from(cards).where(eq(cards.serial, serial)).limit(1);
  if (!card || !tokensMatch(card.walletAuthToken, token)) return null;
  return card;
}

type Registration = { deviceLibraryId: string; passTypeId: string; serial: string };

/** Wallet added the pass to a device. Remembers where to push updates. */
export async function registerPassDevice(
  db: Db,
  card: Card,
  input: Registration & { pushToken: string; now: Date },
): Promise<"created" | "exists"> {
  const { now } = input;
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(walletRegistrations)
      .where(
        and(
          eq(walletRegistrations.deviceLibraryId, input.deviceLibraryId),
          eq(walletRegistrations.passTypeId, input.passTypeId),
          eq(walletRegistrations.serial, input.serial),
        ),
      )
      .limit(1);
    if (existing) {
      if (existing.pushToken !== input.pushToken) {
        await tx
          .update(walletRegistrations)
          .set({ pushToken: input.pushToken })
          .where(eq(walletRegistrations.id, existing.id));
      }
    } else {
      await tx.insert(walletRegistrations).values({
        id: newId("wreg"),
        deviceLibraryId: input.deviceLibraryId,
        passTypeId: input.passTypeId,
        serial: input.serial,
        pushToken: input.pushToken,
        createdAt: now,
      });
    }
    // Read the card's current state here, so a stale copy can't overwrite the install time.
    const [current] = await tx.select().from(cards).where(eq(cards.id, card.id)).limit(1);
    if (!current) return existing ? "exists" : "created";
    // Someone who deleted the pass and added it again is a member again.
    if (current.removedAt) {
      await tx.insert(events).values({
        id: newId("evt"),
        businessId: current.businessId,
        cardId: current.id,
        type: "card_restored",
        source: "system",
        createdAt: now,
      });
    }
    if (current.removedAt || !current.appleInstalledAt) {
      await tx
        .update(cards)
        .set({ appleInstalledAt: current.appleInstalledAt ?? now, removedAt: null, updatedAt: now })
        .where(eq(cards.id, current.id));
    }
    return existing ? "exists" : "created";
  });
}

/**
 * Wallet removed the pass from a device. When no device holds it any more, the
 * customer has deleted their card, which the business sees as "Card removed".
 */
export async function unregisterPassDevice(db: Db, card: Card, input: Registration & { now: Date }): Promise<void> {
  await db
    .delete(walletRegistrations)
    .where(
      and(
        eq(walletRegistrations.deviceLibraryId, input.deviceLibraryId),
        eq(walletRegistrations.passTypeId, input.passTypeId),
        eq(walletRegistrations.serial, input.serial),
      ),
    );
  const [left] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(walletRegistrations)
    .where(eq(walletRegistrations.serial, input.serial));
  if ((left?.count ?? 0) > 0) return;
  // "In Apple Wallet" has to stop being true here, or the card would never be offered
  // the pass again. Adding the pass back sets it in registerPassDevice.
  await db.update(cards).set({ appleInstalledAt: null, updatedAt: input.now }).where(eq(cards.id, card.id));
  await markCardRemoved(db, card.id, input.now);
}

/**
 * Serial numbers of this device's passes that changed after `since` (the tag we
 * returned last time). null means nothing changed. The tag is the newest change time
 * in epoch milliseconds.
 */
export async function updatedSerials(
  db: DbOrTx,
  input: { deviceLibraryId: string; passTypeId: string; since: string | null },
): Promise<{ serialNumbers: string[]; lastUpdated: string } | null> {
  const registered = await db
    .select({ serial: walletRegistrations.serial })
    .from(walletRegistrations)
    .where(
      and(
        eq(walletRegistrations.deviceLibraryId, input.deviceLibraryId),
        eq(walletRegistrations.passTypeId, input.passTypeId),
      ),
    );
  if (registered.length === 0) return null;
  const sinceMs = input.since !== null && /^\d+$/.test(input.since) ? Number(input.since) : null;
  const conditions = [inArray(cards.serial, registered.map((row) => row.serial))];
  if (sinceMs !== null) conditions.push(gt(cards.passUpdatedAt, new Date(sinceMs)));
  const changed = await db
    .select({ serial: cards.serial, passUpdatedAt: cards.passUpdatedAt })
    .from(cards)
    .where(and(...conditions));
  if (changed.length === 0) return null;
  return {
    serialNumbers: changed.map((row) => row.serial),
    lastUpdated: String(Math.max(...changed.map((row) => row.passUpdatedAt.getTime()))),
  };
}

/** Whether Wallet's copy (per its If-Modified-Since header) is already current. HTTP dates have 1 s precision. */
export function isNotModified(ifModifiedSince: string | null, passUpdatedAt: Date): boolean {
  if (!ifModifiedSince) return false;
  const since = Date.parse(ifModifiedSince);
  if (Number.isNaN(since)) return false;
  return Math.floor(passUpdatedAt.getTime() / 1000) * 1000 <= since;
}
