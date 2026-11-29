import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { cards, walletRegistrations } from "@/lib/db/schema";
import { consumerForDeviceToken } from "./cards";

/**
 * Throws away the test card that "Try it as a customer" made for this browser, so
 * replaying the demo doesn't add fake members to the business's numbers.
 *
 * The card is deleted rather than marked removed: removed cards still count as issued
 * and as removals in Analytics, show under the Removed segment, and keep their visits in
 * the visit totals. Rewards, events, offers and messages cascade from the card; wallet
 * registrations are matched by serial, so they go by hand first.
 *
 * Only the card at `businessId` goes. The same browser may hold cards at other
 * businesses, and those are left alone. Returns whether a card was deleted.
 */
export async function discardDemoCard(
  db: Db,
  input: { businessId: string; deviceToken: string | null | undefined },
): Promise<boolean> {
  const device = await consumerForDeviceToken(db, input.deviceToken);
  if (!device) return false;
  return db.transaction(async (tx) => {
    const [card] = await tx
      .select({ id: cards.id, serial: cards.serial })
      .from(cards)
      .where(and(eq(cards.businessId, input.businessId), eq(cards.consumerId, device.consumerId)))
      .limit(1);
    if (!card) return false;
    await tx.delete(walletRegistrations).where(eq(walletRegistrations.serial, card.serial));
    await tx.delete(cards).where(and(eq(cards.id, card.id), eq(cards.businessId, input.businessId)));
    return true;
  });
}
