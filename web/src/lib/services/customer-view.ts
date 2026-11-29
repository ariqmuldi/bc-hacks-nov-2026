import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { BrandView, CardView } from "@/components/customer/types";
import { compareForWallet } from "@/components/customer/tap-copy";
import type { DbOrTx } from "@/lib/db/client";
import { businesses, campaigns, cards, events, programs, tapKeys } from "@/lib/db/schema";
import type { Business, Card, LoyaltyEvent, Program, TapKey } from "@/lib/db/schema";
import { welcomeStampCount } from "@/lib/domain/stamps";
import { designForCard, showsVipCard } from "@/lib/domain/vip-card";
import type { ProgramContext } from "./automations";
import { activeOfferForCard, availableRewards } from "./cards";

// Read-only helpers behind the customer-facing pages (/t, /j, /c, /wallet, /counter).

export type TapKeyContext = { tapKey: TapKey; business: Business; program: Program };

/** The tap key with its business and program, looked up by the id in the tag's URL. */
export async function loadTapKeyContext(db: DbOrTx, publicId: string): Promise<TapKeyContext | null> {
  const [found] = await db
    .select({ tapKey: tapKeys, business: businesses, program: programs })
    .from(tapKeys)
    .innerJoin(businesses, eq(businesses.id, tapKeys.businessId))
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(tapKeys.publicId, publicId))
    .limit(1);
  return found ?? null;
}

async function hasBirthdayTreat(db: DbOrTx, businessId: string): Promise<boolean> {
  const [campaign] = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(
      and(
        eq(campaigns.businessId, businessId),
        eq(campaigns.kind, "automation"),
        eq(campaigns.templateKey, "birthday"),
        eq(campaigns.status, "active"),
      ),
    )
    .limit(1);
  return campaign !== undefined;
}

/** What a customer screen needs to know about a business. Nothing private. */
export async function toBrandView(db: DbOrTx, ctx: ProgramContext): Promise<BrandView> {
  return {
    businessId: ctx.business.id,
    name: ctx.business.name,
    slug: ctx.business.slug,
    design: ctx.business.design,
    rewardLine: ctx.business.design.rewardLine,
    rewardTitle: ctx.program.rewardTitle,
    stampsRequired: ctx.program.stampsRequired,
    welcomeStamps: welcomeStampCount(ctx.program.welcomeStamps, ctx.program.stampsRequired),
    birthdayTreat: await hasBirthdayTreat(db, ctx.business.id),
    live: ctx.business.status === "live",
  };
}

export async function findCardForConsumer(db: DbOrTx, businessId: string, consumerId: string): Promise<Card | null> {
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.businessId, businessId), eq(cards.consumerId, consumerId)))
    .limit(1);
  return card ?? null;
}

export type CardWithContext = { card: Card; ctx: ProgramContext };

/** The card behind a web card link. The access token is the secret: whoever holds it holds the card. */
export async function cardByAccessToken(db: DbOrTx, accessToken: string): Promise<CardWithContext | null> {
  if (!accessToken || accessToken.length > 128) return null;
  const [found] = await db
    .select({ card: cards, business: businesses, program: programs })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .innerJoin(programs, eq(programs.id, cards.programId))
    .where(eq(cards.accessToken, accessToken))
    .limit(1);
  if (!found) return null;
  return { card: found.card, ctx: { business: found.business, program: found.program } };
}

export async function toCardView(db: DbOrTx, card: Card, ctx: ProgramContext, now: Date): Promise<CardView> {
  const rewards = await availableRewards(db, card.id, now);
  const offer = card.removedAt ? null : await activeOfferForCard(db, card, now);
  return {
    id: card.id,
    accessToken: card.accessToken,
    scanCode: card.scanCode,
    stamps: card.stamps,
    stampsRequired: ctx.program.stampsRequired,
    rewardTitle: ctx.program.rewardTitle,
    rewards: rewards.map((reward) => ({
      id: reward.id,
      title: reward.title,
      earnedAt: reward.earnedAt.getTime(),
      expiresAt: reward.expiresAt?.getTime() ?? null,
    })),
    message: card.currentMessage,
    offer: offer
      ? {
          title: offer.offer.title,
          description: offer.offer.description,
          endsAt: offer.expiresAt?.getTime() ?? null,
        }
      : null,
    marketingOptIn: card.marketingOptIn,
    displayName: card.displayName,
    hasBackup: Boolean(card.phone || card.email),
    inAppleWallet: card.appleInstalledAt !== null,
    inGoogleWallet: card.googleSavedAt !== null,
    removed: card.removedAt !== null,
    design: designForCard(ctx.business, card),
    vip: showsVipCard(ctx.business, card),
    version: card.updatedAt.getTime(),
  };
}

export type WalletEntry = { brand: Pick<BrandView, "name" | "slug" | "design">; card: CardView };

/** Every card a consumer holds (not ones they left), closest to a reward first. */
export async function walletEntries(db: DbOrTx, consumerId: string, now: Date): Promise<WalletEntry[]> {
  const list = await db
    .select({ card: cards, business: businesses, program: programs })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .innerJoin(programs, eq(programs.id, cards.programId))
    .where(and(eq(cards.consumerId, consumerId), isNull(cards.removedAt)));
  const entries: WalletEntry[] = [];
  for (const { card, business, program } of list) {
    entries.push({
      brand: { name: business.name, slug: business.slug, design: business.design },
      card: await toCardView(db, card, { business, program }, now),
    });
  }
  return entries.sort((a, b) => compareForWallet(a.card, b.card) || a.brand.name.localeCompare(b.brand.name));
}

/** The customer's own recent history on one card, newest first. */
export async function cardHistory(db: DbOrTx, cardId: string, limit = 12): Promise<LoyaltyEvent[]> {
  return db
    .select()
    .from(events)
    .where(and(eq(events.cardId, cardId), isNull(events.undoneAt)))
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(limit);
}
