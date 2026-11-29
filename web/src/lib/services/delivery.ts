import "server-only";
import { eq } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "@/lib/db/client";
import type { MessageDelivery } from "@/lib/db/json-types";
import { cards, messages } from "@/lib/db/schema";
import { sendAppPush } from "@/lib/push/apns";
import { pushApplePassUpdate } from "@/lib/wallet/apple-push";
import { syncGoogleWalletClass, syncGoogleWalletObject } from "@/lib/wallet/google";

/**
 * Tells every place the card lives that it changed: Apple Wallet (silent push, the
 * phone then fetches the new pass and shows the changed message), Google Wallet, and
 * the Loop app. Each channel is best effort and reports what happened.
 */
export async function deliverCardUpdate(cardId: string, messageId: string | null): Promise<MessageDelivery> {
  const db = await getDb();
  const [card] = await db.select().from(cards).where(eq(cards.id, cardId)).limit(1);
  if (!card) return {};
  const [message] = messageId ? await db.select().from(messages).where(eq(messages.id, messageId)).limit(1) : [];

  const delivery: MessageDelivery = {};
  const [appleWallet, googleWallet, appPush] = await Promise.all([
    pushApplePassUpdate(db, card.serial).catch(() => "failed" as const),
    syncGoogleWalletObject(db, card, message?.body ?? null).catch(() => "failed" as const),
    message
      ? sendAppPush(db, card.consumerId, { cardId: card.id, businessId: card.businessId, body: message.body }).catch(
          () => "failed" as const,
        )
      : Promise.resolve(undefined),
  ]);
  delivery.appleWallet = appleWallet;
  delivery.googleWallet = googleWallet;
  if (appPush) delivery.appPush = appPush;

  if (message) await db.update(messages).set({ delivery }).where(eq(messages.id, message.id));
  return delivery;
}

/**
 * Runs delivery after the response is sent, so a tap confirms on screen without
 * waiting for push services. Outside a request (cron, tests) it runs right away.
 */
export function queueCardDelivery(cardId: string, messageId: string | null): void {
  runAfterResponse(async () => {
    try {
      await deliverCardUpdate(cardId, messageId);
    } catch (error) {
      console.error("[loop] card delivery failed", cardId, error);
    }
  });
}

/**
 * Updates the business's Google Wallet class (design, name, terms) after the response
 * is sent. A no-op when Google Wallet isn't configured.
 */
export function queueGoogleClassSync(businessId: string, baseUrl: string): void {
  runAfterResponse(async () => {
    try {
      const status = await syncGoogleWalletClass(await getDb(), businessId, baseUrl);
      if (status === "failed") console.error("[loop] google wallet class update failed", businessId);
    } catch (error) {
      console.error("[loop] google wallet class update failed", businessId, error);
    }
  });
}

function runAfterResponse(run: () => Promise<void>): void {
  try {
    after(run);
  } catch {
    void run();
  }
}
