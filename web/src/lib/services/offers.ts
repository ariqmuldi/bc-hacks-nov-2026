import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Actor } from "@/lib/auth/dal";
import type { Db, DbOrTx } from "@/lib/db/client";
import type { OfferKind } from "@/lib/db/json-types";
import { auditLog, cardOffers, offers } from "@/lib/db/schema";
import type { Offer } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { offerStatus } from "./staff-utils";
import type { OfferStatus } from "./staff-utils";

export type OfferRow = {
  offer: Offer;
  /** Times a customer has used it. */
  used: number;
  status: OfferStatus;
};

/**
 * Offers open to every member during their window (PROG-06). Offers that a campaign
 * attaches to individual cards are managed with that campaign and aren't listed here.
 */
export async function listBusinessOffers(db: DbOrTx, businessId: string, now: Date): Promise<OfferRow[]> {
  const list = await db
    .select({
      offer: offers,
      // Written out by hand: in a single-table query Drizzle drops table names from
      // interpolated columns, which would turn this into `offer_id = id` inside the subquery.
      used: sql<number>`(
        select count(*) from card_offers co
        where co.offer_id = offers.id and co.redeemed_at is not null
      )::int`,
    })
    .from(offers)
    .where(and(eq(offers.businessId, businessId), eq(offers.scope, "everyone")))
    .orderBy(desc(offers.createdAt))
    .limit(100);
  const order: Record<OfferStatus, number> = { active: 0, scheduled: 1, ended: 2 };
  return list
    .map((row) => ({ ...row, status: offerStatus(row.offer, now) }))
    .sort((a, b) => order[a.status] - order[b.status]);
}

export type CreateOfferInput = {
  businessId: string;
  title: string;
  description: string;
  kind: OfferKind;
  /** Bonus stamps for `bonus_stamps`, percent for `percent_off`; ignored otherwise. */
  value: number;
  startsAt: Date;
  endsAt: Date | null;
  limitPerCard: number;
  actor: Actor;
  now: Date;
};

export async function createOffer(db: Db, input: CreateOfferInput): Promise<Offer> {
  return db.transaction(async (tx) => {
    const [offer] = await tx
      .insert(offers)
      .values({
        id: newId("off"),
        businessId: input.businessId,
        title: input.title.trim(),
        description: input.description.trim(),
        kind: input.kind,
        value: input.kind === "bonus_stamps" || input.kind === "percent_off" ? input.value : 0,
        scope: "everyone",
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        limitPerCard: input.limitPerCard,
        active: true,
        createdAt: input.now,
      })
      .returning();
    await tx.insert(auditLog).values({
      id: newId("aud"),
      businessId: input.businessId,
      actorType: input.actor.type,
      actorId: input.actor.id,
      actorName: input.actor.name,
      action: "offer.create",
      targetType: "offer",
      targetId: offer.id,
      summary: `Created the offer "${offer.title}"`,
      createdAt: input.now,
    });
    return offer;
  });
}

/** Stops an offer now. Customers who already used it keep what they got. */
export async function endOffer(
  db: Db,
  input: { businessId: string; offerId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [offer] = await tx
      .update(offers)
      .set({ active: false, endsAt: input.now })
      .where(
        and(
          eq(offers.id, input.offerId),
          eq(offers.businessId, input.businessId),
          eq(offers.scope, "everyone"),
          eq(offers.active, true),
        ),
      )
      .returning();
    if (!offer) return false;
    await tx.insert(auditLog).values({
      id: newId("aud"),
      businessId: input.businessId,
      actorType: input.actor.type,
      actorId: input.actor.id,
      actorName: input.actor.name,
      action: "offer.end",
      targetType: "offer",
      targetId: offer.id,
      summary: `Ended the offer "${offer.title}"`,
      createdAt: input.now,
    });
    return true;
  });
}

/** Deletes an offer created by mistake. Only works while no customer has it or has used it. */
export async function deleteUnusedOffer(
  db: Db,
  input: { businessId: string; offerId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [used] = await tx
      .select({ id: cardOffers.id })
      .from(cardOffers)
      .where(eq(cardOffers.offerId, input.offerId))
      .limit(1);
    if (used) return false;
    const [offer] = await tx
      .delete(offers)
      .where(and(eq(offers.id, input.offerId), eq(offers.businessId, input.businessId), eq(offers.scope, "everyone")))
      .returning();
    if (!offer) return false;
    await tx.insert(auditLog).values({
      id: newId("aud"),
      businessId: input.businessId,
      actorType: input.actor.type,
      actorId: input.actor.id,
      actorName: input.actor.name,
      action: "offer.delete",
      targetType: "offer",
      targetId: offer.id,
      summary: `Deleted the unused offer "${offer.title}"`,
      createdAt: input.now,
    });
    return true;
  });
}
