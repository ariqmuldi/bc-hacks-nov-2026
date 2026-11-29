import "server-only";
import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { cards, devices } from "@/lib/db/schema";
import { consumerForDeviceToken, registerDevice } from "./cards";

// How a browser gets tied to the anonymous person who owns a card. A browser is a
// "device" (a cookie); a "consumer" owns cards. Opening a card's secret link on a new
// phone should make taps on that phone find the card.

export type LinkOutcome =
  | { status: "already_linked" }
  /** A device was created for the card's owner. Store `deviceToken` in the cookie. */
  | { status: "linked"; deviceToken: string }
  /** This browser had an identity with no cards, so it was folded into the card's owner. */
  | { status: "adopted" }
  /**
   * This browser already holds other cards under a different identity. Merging the
   * two changes whose cards these are, so it needs the person to say yes first.
   */
  | { status: "conflict"; otherCards: number };

async function liveCardCount(db: Db, consumerId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(cards)
    .where(and(eq(cards.consumerId, consumerId), isNull(cards.removedAt)));
  return row?.count ?? 0;
}

/**
 * Moves everything one consumer holds to another: their devices, and every card at a
 * business where the target doesn't already have one. Cards at a business both hold
 * stay with the old consumer (the target's own card wins).
 */
export async function mergeConsumers(db: Db, fromConsumerId: string, intoConsumerId: string): Promise<void> {
  if (fromConsumerId === intoConsumerId) return;
  await db.transaction(async (tx) => {
    const held = await tx
      .select({ businessId: cards.businessId })
      .from(cards)
      .where(eq(cards.consumerId, intoConsumerId));
    const heldBusinesses = held.map((row) => row.businessId);
    await tx
      .update(cards)
      .set({ consumerId: intoConsumerId })
      .where(
        and(
          eq(cards.consumerId, fromConsumerId),
          heldBusinesses.length > 0 ? notInArray(cards.businessId, heldBusinesses) : undefined,
        ),
      );
    await tx.update(devices).set({ consumerId: intoConsumerId }).where(eq(devices.consumerId, fromConsumerId));
  });
}

/**
 * Called when a card's link is opened. Links the browser to the card's owner when
 * that is harmless, and reports a conflict when the browser already holds other cards.
 */
export async function linkBrowserToConsumer(
  db: Db,
  deviceToken: string | null,
  targetConsumerId: string,
): Promise<LinkOutcome> {
  const current = await consumerForDeviceToken(db, deviceToken);
  if (!current) {
    const created = await registerDevice(db, { platform: "web", consumerId: targetConsumerId });
    return { status: "linked", deviceToken: created.deviceToken };
  }
  if (current.consumerId === targetConsumerId) return { status: "already_linked" };
  const otherCards = await liveCardCount(db, current.consumerId);
  if (otherCards > 0) return { status: "conflict", otherCards };
  await mergeConsumers(db, current.consumerId, targetConsumerId);
  return { status: "adopted" };
}

/** The explicit "use this card on this phone" choice after a conflict. */
export async function adoptConsumer(db: Db, deviceToken: string | null, targetConsumerId: string): Promise<LinkOutcome> {
  const current = await consumerForDeviceToken(db, deviceToken);
  if (!current) {
    const created = await registerDevice(db, { platform: "web", consumerId: targetConsumerId });
    return { status: "linked", deviceToken: created.deviceToken };
  }
  if (current.consumerId === targetConsumerId) return { status: "already_linked" };
  await mergeConsumers(db, current.consumerId, targetConsumerId);
  return { status: "adopted" };
}
