import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { cards, messages } from "@/lib/db/schema";
import type { Message } from "@/lib/db/schema";
import { truncateForLockScreen } from "@/lib/domain/message-text";
import { newId } from "@/lib/ids";
import { DAY_MS } from "@/lib/time";

/** Marketing messages this business actually sent to the card in the last 7 days (AUTO-19). */
export async function marketingSentLast7Days(tx: DbOrTx, cardId: string, now: Date): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(messages)
    .where(
      and(
        eq(messages.cardId, cardId),
        eq(messages.kind, "marketing"),
        eq(messages.status, "sent"),
        gte(messages.sentAt, new Date(now.getTime() - 7 * DAY_MS)),
      ),
    );
  return row?.count ?? 0;
}

/**
 * Puts text in the card's offer area. Changing this field is what makes Apple and
 * Google Wallet show a lock-screen notification (PRD §10.1).
 */
export async function setCardMessage(tx: DbOrTx, cardId: string, body: string, now: Date): Promise<void> {
  await tx
    .update(cards)
    .set({ currentMessage: body, currentMessageAt: now, passUpdatedAt: now, updatedAt: now })
    .where(eq(cards.id, cardId));
}

type NewMessage = {
  businessId: string;
  cardId: string;
  body: string;
  kind: "transactional" | "marketing";
  now: Date;
  campaignId?: string | null;
  variantId?: string | null;
  offerId?: string | null;
  dedupeKey?: string | null;
};

/**
 * Records a message as sent and shows it on the card. Pushing to devices happens after commit.
 * `updatesCard: false` leaves the card's offer area alone, for messages the Loop app shows
 * itself (nearby alerts): changing it would make Wallet announce the same message again.
 */
export async function recordSentMessage(
  tx: DbOrTx,
  input: NewMessage & { updatesCard?: boolean },
): Promise<Message> {
  const body = truncateForLockScreen(input.body);
  if (input.updatesCard !== false) await setCardMessage(tx, input.cardId, body, input.now);
  const [message] = await tx
    .insert(messages)
    .values({
      id: newId("msg"),
      businessId: input.businessId,
      cardId: input.cardId,
      campaignId: input.campaignId ?? null,
      variantId: input.variantId ?? null,
      kind: input.kind,
      body,
      status: "sent",
      sentAt: input.now,
      offerId: input.offerId ?? null,
      dedupeKey: input.dedupeKey ?? null,
      createdAt: input.now,
    })
    .returning();
  return message;
}

/** Records a message that was deliberately not sent (holdout, skipped) or is waiting (queued). */
export async function recordUnsentMessage(
  tx: DbOrTx,
  input: NewMessage & {
    status: "holdout" | "skipped" | "queued";
    skipReason?: string | null;
    scheduledFor?: Date | null;
  },
): Promise<Message> {
  const [message] = await tx
    .insert(messages)
    .values({
      id: newId("msg"),
      businessId: input.businessId,
      cardId: input.cardId,
      campaignId: input.campaignId ?? null,
      variantId: input.variantId ?? null,
      kind: input.kind,
      body: truncateForLockScreen(input.body),
      status: input.status,
      skipReason: input.skipReason ?? null,
      scheduledFor: input.scheduledFor ?? null,
      offerId: input.offerId ?? null,
      dedupeKey: input.dedupeKey ?? null,
      createdAt: input.now,
    })
    .returning();
  return message;
}
