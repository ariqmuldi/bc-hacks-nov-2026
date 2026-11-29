import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import type { Category } from "@/lib/db/json-types";
import { businesses, campaigns, cardOffers, cards, events, messages, offers, programs, rewards } from "@/lib/db/schema";
import type { Card, Offer, Reward } from "@/lib/db/schema";
import { CATEGORY_INFO } from "@/lib/domain/defaults";
import { activeOfferForCard } from "@/lib/services/cards";
import { activeNearbyCampaigns, nearbyPromotionsForCard } from "@/lib/services/nearby";
import { referralStats } from "@/lib/services/referrals";
import { startOfZonedMonth } from "@/lib/time";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { ApiError } from "./http";
import type { ApiCaller } from "./http";
import {
  compareCards,
  serializeActivity,
  serializeCard,
  serializeMessage,
} from "./serializers";
import type { BusinessBundle, CardBundle, SerializeOptions } from "./serializers";
import type { ApiActivityItem, ApiCard, ApiMembershipSummary, ApiMessage, ApiSavings } from "./types";

type BundleFilter =
  /** Businesses shown in the consumer app: live, verified by an admin, and on the map. */
  | { listed: true }
  /** Specific businesses, whatever their state (a card can outlive its business going quiet). */
  | { ids: string[] };

/** Loads businesses with everything a `BusinessSummary` needs, in a handful of queries. */
export async function loadBusinessBundles(
  db: DbOrTx,
  filter: BundleFilter,
  consumerId: string | null,
  now: Date,
): Promise<BusinessBundle[]> {
  if ("ids" in filter && filter.ids.length === 0) return [];
  const where =
    "ids" in filter
      ? inArray(businesses.id, filter.ids)
      : and(
          eq(businesses.status, "live"),
          isNotNull(businesses.verifiedAt),
          isNotNull(businesses.latitude),
          isNotNull(businesses.longitude),
        );
  const found = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(where);
  if (found.length === 0) return [];
  const ids = found.map((row) => row.business.id);

  const memberCounts = await db
    .select({ businessId: cards.businessId, count: sql<number>`count(*)::int` })
    .from(cards)
    .where(and(inArray(cards.businessId, ids), isNull(cards.removedAt)))
    .groupBy(cards.businessId);

  const openOffers = await db
    .select()
    .from(offers)
    .where(
      and(
        inArray(offers.businessId, ids),
        eq(offers.scope, "everyone"),
        eq(offers.active, true),
        lte(offers.startsAt, now),
        or(isNull(offers.endsAt), gt(offers.endsAt, now)),
      ),
    )
    .orderBy(desc(offers.createdAt));

  const memberships = new Map<string, ApiMembershipSummary>();
  if (consumerId) {
    const mine = await db
      .select({
        cardId: cards.id,
        businessId: cards.businessId,
        stamps: cards.stamps,
        rewardsAvailable: sql<number>`(
          select count(*) from rewards r
          where r.card_id = ${cards.id} and r.redeemed_at is null and r.voided_at is null
            and (r.expires_at is null or r.expires_at > ${now.toISOString()}::timestamptz)
        )::int`,
      })
      .from(cards)
      .where(and(eq(cards.consumerId, consumerId), inArray(cards.businessId, ids), isNull(cards.removedAt)));
    for (const row of mine) {
      const program = found.find((entry) => entry.business.id === row.businessId)?.program;
      if (!program) continue;
      memberships.set(row.businessId, {
        cardId: row.cardId,
        stamps: row.stamps,
        stampsRequired: program.stampsRequired,
        rewardsAvailable: row.rewardsAvailable,
      });
    }
  }

  return found.map(({ business, program }) => ({
    business,
    program,
    memberCount: memberCounts.find((row) => row.businessId === business.id)?.count ?? 0,
    activeOffer: openOffers.find((offer) => offer.businessId === business.id) ?? null,
    membership: memberships.get(business.id) ?? null,
  }));
}

/** Every business-wide offer a business is running right now. */
export async function loadOpenOffers(db: DbOrTx, businessId: string, now: Date): Promise<Offer[]> {
  return db
    .select()
    .from(offers)
    .where(
      and(
        eq(offers.businessId, businessId),
        eq(offers.scope, "everyone"),
        eq(offers.active, true),
        lte(offers.startsAt, now),
        or(isNull(offers.endsAt), gt(offers.endsAt, now)),
      ),
    )
    .orderBy(desc(offers.createdAt));
}

/** Case-insensitive match over name, tagline and category, as GET /businesses?q= documents. */
export function matchesQuery(bundle: BusinessBundle, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const { business } = bundle;
  const haystack = [
    business.name,
    business.tagline,
    business.category.replace(/_/g, " "),
    CATEGORY_INFO[business.category]?.label ?? "",
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function isCategory(value: string): value is Category {
  return value in CATEGORY_INFO;
}

async function bundlesForCards(db: DbOrTx, list: Card[], consumerId: string, now: Date): Promise<CardBundle[]> {
  if (list.length === 0) return [];
  const cardIds = list.map((card) => card.id);
  const businessBundles = await loadBusinessBundles(
    db,
    { ids: [...new Set(list.map((card) => card.businessId))] },
    consumerId,
    now,
  );
  const waiting: Reward[] = await db
    .select()
    .from(rewards)
    .where(
      and(
        inArray(rewards.cardId, cardIds),
        isNull(rewards.redeemedAt),
        isNull(rewards.voidedAt),
        or(isNull(rewards.expiresAt), gt(rewards.expiresAt, now)),
      ),
    )
    .orderBy(rewards.earnedAt);
  const saved = await db
    .select({ cardId: rewards.cardId, cents: sql<number>`coalesce(sum(${rewards.valueCents}), 0)::int` })
    .from(rewards)
    .where(and(inArray(rewards.cardId, cardIds), isNotNull(rewards.redeemedAt)))
    .groupBy(rewards.cardId);
  const walletPassAvailable = isAppleWalletConfigured();
  const nearbyCandidates = await activeNearbyCampaigns(db, [...new Set(list.map((card) => card.businessId))]);

  const result: CardBundle[] = [];
  for (const card of list) {
    const business = businessBundles.find((bundle) => bundle.business.id === card.businessId);
    if (!business) continue;
    const active = await activeOfferForCard(db, card, now);
    const nearbyPromotions = await nearbyPromotionsForCard(db, card, now, {
      ctx: { business: business.business, program: business.program },
      candidates: nearbyCandidates,
    });
    result.push({
      card,
      business,
      rewards: waiting.filter((reward) => reward.cardId === card.id),
      totalSavedCents: saved.find((row) => row.cardId === card.id)?.cents ?? 0,
      activeOffer: active ? { offer: active.offer, expiresAt: active.expiresAt } : null,
      walletPassAvailable,
      nearbyPromotions,
      referral: await referralStats(db, card, business.program),
    });
  }
  return result;
}

/** The caller's cards, in the documented order. Removed cards are left out. */
export async function loadCards(db: DbOrTx, caller: ApiCaller, options: SerializeOptions): Promise<ApiCard[]> {
  const list = await db
    .select()
    .from(cards)
    .where(and(eq(cards.consumerId, caller.consumerId), isNull(cards.removedAt)));
  const bundles = await bundlesForCards(db, list, caller.consumerId, options.now);
  return bundles.sort(compareCards).map((bundle) => serializeCard(bundle, options));
}

/**
 * The caller's card with this id. Unknown and removed cards are "not found"; a card
 * that belongs to someone else is "forbidden", as the contract documents.
 */
export async function requireOwnCard(db: DbOrTx, caller: ApiCaller, cardId: string): Promise<Card> {
  const [card] = await db.select().from(cards).where(eq(cards.id, cardId)).limit(1);
  if (!card) throw new ApiError("not_found", "That card doesn't exist.");
  if (card.consumerId !== caller.consumerId) throw new ApiError("forbidden", "That card belongs to someone else.");
  if (card.removedAt) throw new ApiError("not_found", "That card doesn't exist.");
  return card;
}

export async function serializeOneCard(
  db: DbOrTx,
  card: Card,
  caller: ApiCaller,
  options: SerializeOptions,
): Promise<ApiCard> {
  const [bundle] = await bundlesForCards(db, [card], caller.consumerId, options.now);
  if (!bundle) throw new ApiError("not_found", "That card doesn't exist.");
  return serializeCard(bundle, options);
}

/** Reloads a card by id and serializes it; used after a mutation. */
export async function serializeCardById(
  db: DbOrTx,
  cardId: string,
  caller: ApiCaller,
  options: SerializeOptions,
): Promise<ApiCard | null> {
  const [card] = await db.select().from(cards).where(eq(cards.id, cardId)).limit(1);
  if (!card || card.consumerId !== caller.consumerId) return null;
  return serializeOneCard(db, card, caller, options);
}

export async function loadActivity(db: DbOrTx, cardId: string, limit = 50): Promise<ApiActivityItem[]> {
  const list = await db
    .select()
    .from(events)
    .where(and(eq(events.cardId, cardId), isNull(events.undoneAt)))
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(limit);
  return list.map(serializeActivity);
}

type MessageFilter = { cardIds: string[]; since?: Date | null; limit: number; ids?: string[] };

/** Sent messages for the given cards, newest first, each with the offer it carried. */
export async function loadMessages(db: DbOrTx, filter: MessageFilter): Promise<ApiMessage[]> {
  if (filter.cardIds.length === 0) return [];
  const conditions = [inArray(messages.cardId, filter.cardIds), eq(messages.status, "sent"), isNotNull(messages.sentAt)];
  if (filter.since) conditions.push(gt(messages.sentAt, filter.since));
  if (filter.ids) conditions.push(inArray(messages.id, filter.ids));
  const list = await db
    .select({ message: messages, businessName: businesses.name, trigger: campaigns.trigger })
    .from(messages)
    .innerJoin(businesses, eq(businesses.id, messages.businessId))
    .leftJoin(campaigns, eq(campaigns.id, messages.campaignId))
    .where(and(...conditions))
    .orderBy(desc(messages.sentAt), desc(messages.id))
    .limit(filter.limit);

  const offerIds = [...new Set(list.map((row) => row.message.offerId).filter((id): id is string => id !== null))];
  const offerRows = offerIds.length > 0 ? await db.select().from(offers).where(inArray(offers.id, offerIds)) : [];
  const assignments =
    offerIds.length > 0
      ? await db
          .select()
          .from(cardOffers)
          .where(and(inArray(cardOffers.cardId, filter.cardIds), inArray(cardOffers.offerId, offerIds)))
          .orderBy(desc(cardOffers.assignedAt))
      : [];

  return list.map(({ message, businessName, trigger }) => {
    const offer = message.offerId ? offerRows.find((row) => row.id === message.offerId) : undefined;
    const assignment = offer
      ? assignments.find((row) => row.cardId === message.cardId && row.offerId === offer.id)
      : undefined;
    return serializeMessage(
      message,
      businessName,
      offer ? { offer, expiresAt: assignment?.expiresAt ?? offer.endsAt } : null,
      trigger?.type === "nearby",
    );
  });
}

/** What the caller has saved through redeemed rewards, across every program they've used. */
export async function loadSavings(db: DbOrTx, caller: ApiCaller, now: Date): Promise<ApiSavings> {
  const redeemed = await db
    .select({
      businessId: businesses.id,
      businessName: businesses.name,
      timezone: businesses.timezone,
      valueCents: rewards.valueCents,
      redeemedAt: rewards.redeemedAt,
    })
    .from(rewards)
    .innerJoin(cards, eq(cards.id, rewards.cardId))
    .innerJoin(businesses, eq(businesses.id, rewards.businessId))
    .where(and(eq(cards.consumerId, caller.consumerId), isNotNull(rewards.redeemedAt)));

  const byBusiness = new Map<string, { businessId: string; businessName: string; savedCents: number; rewardsRedeemed: number }>();
  let totalSavedCents = 0;
  let thisMonthCents = 0;
  for (const row of redeemed) {
    totalSavedCents += row.valueCents;
    if (row.redeemedAt && row.redeemedAt >= startOfZonedMonth(now, row.timezone)) thisMonthCents += row.valueCents;
    const entry = byBusiness.get(row.businessId) ?? {
      businessId: row.businessId,
      businessName: row.businessName,
      savedCents: 0,
      rewardsRedeemed: 0,
    };
    entry.savedCents += row.valueCents;
    entry.rewardsRedeemed += 1;
    byBusiness.set(row.businessId, entry);
  }
  return {
    currency: "CAD",
    totalSavedCents,
    thisMonthCents,
    rewardsRedeemed: redeemed.length,
    byBusiness: [...byBusiness.values()].sort((a, b) => b.savedCents - a.savedCents),
  };
}
