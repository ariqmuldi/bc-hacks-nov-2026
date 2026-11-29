// Turns database rows into the JSON shapes documented in docs/api.md. Pure functions:
// no database access here, so the contract is easy to test.
import type { Business, Campaign, Card, LoyaltyEvent, Message, Offer, Program, Reward } from "@/lib/db/schema";
import { inviteUrl } from "@/lib/domain/referrals";
import { distanceMeters } from "@/lib/format";
import type { ReferralStats } from "@/lib/services/referrals";
import { DAY_MS, isOpenNow, todayHoursLabel } from "@/lib/time";
import type {
  ApiActivityItem,
  ApiBrand,
  ApiBusinessDetail,
  ApiBusinessSummary,
  ApiCard,
  ApiDayHours,
  ApiMembershipSummary,
  ApiMessage,
  ApiNearbyPromotion,
  ApiOffer,
  ApiProgram,
  ApiReward,
} from "./types";

/** A business joined to its program, with the numbers the summary needs. */
export type BusinessBundle = {
  business: Business;
  program: Program;
  /** Cards that haven't been removed. */
  memberCount: number;
  /** The business-wide offer running right now, if any. */
  activeOffer: Offer | null;
  /** The caller's own card at this business, if they have one. */
  membership: ApiMembershipSummary | null;
};

export type SerializeOptions = {
  /** Public origin, for absolute URLs. */
  baseUrl: string;
  now: Date;
  /** Where the caller is, when they shared it. */
  origin: { latitude: number; longitude: number } | null;
};

/** A business counts as new for its first 30 days on Loop. */
const NEW_BUSINESS_DAYS = 30;

export function serializeOffer(offer: Offer, endsAt: Date | null = offer.endsAt): ApiOffer {
  return {
    id: offer.id,
    kind: offer.kind,
    title: offer.title,
    description: offer.description,
    endsAt: endsAt ? endsAt.toISOString() : null,
  };
}

export function serializeBrand(business: Business, baseUrl: string): ApiBrand {
  const design = business.design;
  return {
    backgroundColor: design.backgroundColor,
    foregroundColor: design.foregroundColor,
    labelColor: design.labelColor,
    accentColor: design.accentColor,
    stampIcon: design.stampIcon,
    logoText: design.logoText,
    // Only an uploaded logo gets a URL; otherwise clients draw the monogram themselves.
    logoUrl: design.logoDataUrl
      ? `${baseUrl}/api/public/businesses/${business.id}/logo.png?v=${business.designVersion}`
      : null,
    heroImageUrl: null,
  };
}

export function serializeProgram(business: Business, program: Program): ApiProgram {
  return {
    id: program.id,
    name: program.name,
    summary: business.design.rewardLine,
    stampsRequired: program.stampsRequired,
    rewardTitle: program.rewardTitle,
    rewardValueCents: program.rewardValueCents,
  };
}

export function serializeBusinessSummary(bundle: BusinessBundle, options: SerializeOptions): ApiBusinessSummary {
  const { business, program } = bundle;
  const hasLocation = business.latitude !== null && business.longitude !== null;
  return {
    id: business.id,
    slug: business.slug,
    name: business.name,
    category: business.category,
    tagline: business.tagline,
    address: business.address,
    city: business.city,
    // Listed businesses always have coordinates; 0 only appears inside a card for one that doesn't.
    latitude: business.latitude ?? 0,
    longitude: business.longitude ?? 0,
    distanceMeters:
      options.origin && hasLocation
        ? distanceMeters(
            options.origin.latitude,
            options.origin.longitude,
            business.latitude ?? 0,
            business.longitude ?? 0,
          )
        : null,
    isOpenNow: isOpenNow(business.hours, business.timezone, options.now),
    todayHours: todayHoursLabel(business.hours, business.timezone, options.now),
    brand: serializeBrand(business, options.baseUrl),
    program: serializeProgram(business, program),
    activeOffer: bundle.activeOffer ? serializeOffer(bundle.activeOffer) : null,
    memberCount: bundle.memberCount,
    isNew: options.now.getTime() - business.createdAt.getTime() < NEW_BUSINESS_DAYS * DAY_MS,
    membership: bundle.membership,
  };
}

/** Always seven entries, Sunday (0) to Saturday (6). */
export function serializeHours(business: Business): ApiDayHours[] {
  return Array.from({ length: 7 }, (_, day) => {
    const entry = business.hours?.[day];
    const open = entry?.opens && entry.closes ? entry : null;
    return { day, opens: open?.opens ?? null, closes: open?.closes ?? null };
  });
}

export function serializeBusinessDetail(
  bundle: BusinessBundle,
  offers: Offer[],
  options: SerializeOptions,
): ApiBusinessDetail {
  const { business, program } = bundle;
  return {
    ...serializeBusinessSummary(bundle, options),
    description: business.description,
    phone: business.phone,
    website: business.website,
    hours: serializeHours(business),
    offers: offers.map((offer) => serializeOffer(offer)),
    terms: program.terms,
  };
}

export function serializeReward(reward: Reward): ApiReward {
  return {
    id: reward.id,
    title: reward.title,
    valueCents: reward.valueCents,
    earnedAt: reward.earnedAt.toISOString(),
    expiresAt: reward.expiresAt ? reward.expiresAt.toISOString() : null,
  };
}

export type CardBundle = {
  card: Card;
  business: BusinessBundle;
  /** Earned, unused and unexpired, oldest first. */
  rewards: Reward[];
  /** Value of every reward this card has redeemed. */
  totalSavedCents: number;
  /** The offer that would apply to this card's next visit. */
  activeOffer: { offer: Offer; expiresAt: Date | null } | null;
  walletPassAvailable: boolean;
  /** Nearby promotions this card should watch for (see services/nearby.ts). */
  nearbyPromotions: Campaign[];
  /** Invite terms and results, or null when this card can't invite right now. */
  referral: ReferralStats | null;
};

export function serializeCard(bundle: CardBundle, options: SerializeOptions): ApiCard {
  const { card, business, rewards } = bundle;
  const membership: ApiMembershipSummary = {
    cardId: card.id,
    stamps: card.stamps,
    stampsRequired: business.program.stampsRequired,
    rewardsAvailable: rewards.length,
  };
  return {
    id: card.id,
    businessId: card.businessId,
    business: serializeBusinessSummary({ ...business, membership }, options),
    stamps: card.stamps,
    stampsRequired: business.program.stampsRequired,
    rewardsAvailable: rewards.length,
    rewards: rewards.map(serializeReward),
    lifetimeVisits: card.visitCount,
    totalSavedCents: bundle.totalSavedCents,
    joinedAt: card.joinedAt.toISOString(),
    lastVisitAt: card.lastVisitAt ? card.lastVisitAt.toISOString() : null,
    marketingOptIn: card.marketingOptIn,
    scanCode: card.scanCode,
    latestMessage:
      card.currentMessage && card.currentMessageAt
        ? { body: card.currentMessage, sentAt: card.currentMessageAt.toISOString() }
        : null,
    activeOffer: bundle.activeOffer ? serializeOffer(bundle.activeOffer.offer, bundle.activeOffer.expiresAt) : null,
    walletPassAvailable: bundle.walletPassAvailable,
    webCardUrl: `${options.baseUrl}/c/${card.accessToken}`,
    nearbyPromotions: bundle.nearbyPromotions.flatMap((campaign) => {
      const promotion = serializeNearbyPromotion(campaign, business.business.timezone);
      return promotion ? [promotion] : [];
    }),
    referral: bundle.referral
      ? {
          url: inviteUrl(options.baseUrl, bundle.referral.code),
          friendStamps: bundle.referral.friendStamps,
          friendStartStamps: bundle.referral.friendStartStamps,
          referrerStamps: bundle.referral.referrerStamps,
          friendsJoined: bundle.referral.friendsJoined,
          friendsRewarded: bundle.referral.friendsRewarded,
        }
      : null,
  };
}

/** The app-facing shape of a nearby promotion. Spot names stay on the dashboard. */
export function serializeNearbyPromotion(campaign: Campaign, timeZone: string): ApiNearbyPromotion | null {
  const trigger = campaign.trigger;
  if (trigger.type !== "nearby") return null;
  return {
    id: campaign.id,
    spots: trigger.spots.map((spot) => ({
      id: spot.id,
      latitude: spot.latitude,
      longitude: spot.longitude,
      radiusMeters: spot.radiusMeters,
    })),
    activeHours: trigger.activeHours ? { ...trigger.activeHours, timeZone } : null,
  };
}

/** Cards with a reward waiting first, then fewest stamps to go, then most recently used. */
export function compareCards(a: CardBundle, b: CardBundle): number {
  const aReady = a.rewards.length > 0 ? 0 : 1;
  const bReady = b.rewards.length > 0 ? 0 : 1;
  if (aReady !== bReady) return aReady - bReady;
  const aLeft = a.business.program.stampsRequired - a.card.stamps;
  const bLeft = b.business.program.stampsRequired - b.card.stamps;
  if (aLeft !== bLeft) return aLeft - bLeft;
  return (b.card.lastVisitAt?.getTime() ?? 0) - (a.card.lastVisitAt?.getTime() ?? 0);
}

const stampWord = (count: number) => `${Math.abs(count)} stamp${Math.abs(count) === 1 ? "" : "s"}`;

/** A log event in the customer's own words (the dashboard has its own, more detailed wording). */
export function serializeActivity(event: LoyaltyEvent): ApiActivityItem {
  const base = { id: event.id, stampsDelta: event.stampsDelta, occurredAt: event.createdAt.toISOString() };
  const rewardTitle = event.meta?.rewardTitle ?? null;
  switch (event.type) {
    case "join":
      return {
        ...base,
        type: "join",
        title: "Joined",
        detail: event.stampsDelta > 0 ? `Welcome ${event.stampsDelta === 1 ? "stamp" : "stamps"} added` : null,
      };
    case "stamp":
      return {
        ...base,
        type: "stamp",
        title: `+${stampWord(event.stampsDelta)}`,
        detail: event.meta?.offerTitle && (event.meta.bonusStamps ?? 0) > 0 ? `${event.meta.offerTitle} applied` : null,
      };
    case "reward_earned":
      return { ...base, type: "reward_earned", title: "Reward earned", detail: rewardTitle };
    case "reward_granted":
      return { ...base, type: "reward_earned", title: "Reward added by staff", detail: rewardTitle };
    case "redeem":
      return { ...base, type: "redeem", title: "Reward used", detail: rewardTitle };
    case "adjust":
      return {
        ...base,
        type: "adjust",
        title:
          event.stampsDelta >= 0
            ? `+${stampWord(event.stampsDelta)} added by staff`
            : `${stampWord(event.stampsDelta)} removed by staff`,
        detail: event.reason,
      };
    case "offer_applied":
      return { ...base, type: "offer", title: "Offer used", detail: event.meta?.offerTitle ?? null };
    case "reward_voided":
      return { ...base, type: "other", title: "Reward removed by staff", detail: event.reason };
    case "card_removed":
      return { ...base, type: "other", title: "Left the program", detail: null };
    case "card_restored":
      return { ...base, type: "other", title: "Rejoined", detail: null };
    case "opt_out":
      return { ...base, type: "other", title: "Offers turned off", detail: null };
    case "opt_in":
      return { ...base, type: "other", title: "Offers turned on", detail: null };
    case "referral_bonus":
      return {
        ...base,
        type: "referral",
        title: `+${stampWord(event.stampsDelta)}, friend bonus`,
        detail: event.meta?.referralRole === "referrer" ? "A friend you invited visited" : "You joined through a friend's invite",
      };
  }
}

export function serializeMessage(
  message: Message,
  businessName: string,
  offer: { offer: Offer; expiresAt: Date | null } | null,
  shownAsNearbyAlert = false,
): ApiMessage {
  return {
    id: message.id,
    cardId: message.cardId,
    businessId: message.businessId,
    businessName,
    kind: message.kind,
    body: message.body,
    sentAt: (message.sentAt ?? message.createdAt).toISOString(),
    offer: offer ? serializeOffer(offer.offer, offer.expiresAt) : null,
    shownAsNearbyAlert,
  };
}
