import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import type { Db, DbOrTx } from "@/lib/db/client";
import {
  businesses,
  cards,
  consumers,
  devices,
  events,
  messages,
  rewards,
  walletRegistrations,
} from "@/lib/db/schema";

// A customer's right to see, take away and delete their data (SEC-13).

export type DeletionSummary = { cards: number; businesses: string[] };

/**
 * Deletes one person everywhere: every card at every business, with its stamps,
 * rewards, history and messages, plus the devices and wallet registrations that point
 * at them. Businesses lose this customer from their lists. Not reversible.
 */
export async function deleteConsumerData(db: Db, consumerId: string): Promise<DeletionSummary> {
  return db.transaction(async (tx) => {
    const owned = await tx
      .select({ serial: cards.serial, business: businesses.name })
      .from(cards)
      .innerJoin(businesses, eq(businesses.id, cards.businessId))
      .where(eq(cards.consumerId, consumerId));
    const serials = owned.map((row) => row.serial);
    if (serials.length > 0) {
      // Not linked by a foreign key, so remove these by hand before the cards go.
      await tx.delete(walletRegistrations).where(inArray(walletRegistrations.serial, serials));
    }
    // Cards, rewards, events, messages, offers and devices all cascade from the consumer.
    await tx.delete(consumers).where(eq(consumers.id, consumerId));
    return { cards: owned.length, businesses: owned.map((row) => row.business) };
  });
}

export type ConsumerExport = {
  exportedAt: string;
  note: string;
  devices: Array<{ platform: string; addedAt: string; lastSeenAt: string }>;
  cards: Array<{
    business: string;
    joinedAt: string;
    leftAt: string | null;
    stamps: number;
    lifetimeStamps: number;
    visits: number;
    promotions: boolean;
    name: string | null;
    birthday: string | null;
    phone: string | null;
    email: string | null;
    rewards: Array<{ title: string; earnedAt: string; expiresAt: string | null; usedAt: string | null }>;
    history: Array<{ type: string; at: string; stamps: number; amountCents: number | null }>;
    messages: Array<{ kind: string; text: string; sentAt: string | null }>;
  }>;
};

/** Everything stored about one person, in a readable shape they can download. */
export async function exportConsumerData(db: DbOrTx, consumerId: string, now: Date): Promise<ConsumerExport> {
  const deviceRows = await db.select().from(devices).where(eq(devices.consumerId, consumerId));
  const cardRows = await db
    .select({ card: cards, business: businesses.name })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .where(eq(cards.consumerId, consumerId));

  const exported: ConsumerExport["cards"] = [];
  for (const { card, business } of cardRows) {
    const rewardRows = await db.select().from(rewards).where(eq(rewards.cardId, card.id)).orderBy(desc(rewards.earnedAt));
    const eventRows = await db.select().from(events).where(eq(events.cardId, card.id)).orderBy(desc(events.createdAt));
    const messageRows = await db
      .select()
      .from(messages)
      .where(eq(messages.cardId, card.id))
      .orderBy(desc(messages.createdAt));
    exported.push({
      business,
      joinedAt: card.joinedAt.toISOString(),
      leftAt: card.removedAt?.toISOString() ?? null,
      stamps: card.stamps,
      lifetimeStamps: card.lifetimeStamps,
      visits: card.visitCount,
      promotions: card.marketingOptIn,
      name: card.displayName,
      birthday:
        card.birthdayMonth && card.birthdayDay
          ? `${String(card.birthdayMonth).padStart(2, "0")}-${String(card.birthdayDay).padStart(2, "0")}`
          : null,
      phone: card.phone,
      email: card.email,
      rewards: rewardRows.map((reward) => ({
        title: reward.title,
        earnedAt: reward.earnedAt.toISOString(),
        expiresAt: reward.expiresAt?.toISOString() ?? null,
        usedAt: reward.redeemedAt?.toISOString() ?? null,
      })),
      history: eventRows.map((event) => ({
        type: event.type,
        at: event.createdAt.toISOString(),
        stamps: event.stampsDelta,
        amountCents: event.amountCents,
      })),
      // Only messages that were actually sent to this person.
      messages: messageRows
        .filter((message) => message.status === "sent")
        .map((message) => ({ kind: message.kind, text: message.body, sentAt: message.sentAt?.toISOString() ?? null })),
    });
  }

  return {
    exportedAt: now.toISOString(),
    note: "This is everything Loop stores about the anonymous wallet this card belongs to. Loop does not store your location.",
    devices: deviceRows.map((device) => ({
      platform: device.platform,
      addedAt: device.createdAt.toISOString(),
      lastSeenAt: device.lastSeenAt.toISOString(),
    })),
    cards: exported,
  };
}
