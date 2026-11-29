// JSON shapes of the mobile API. This file mirrors docs/api.md field for field;
// change both together.
import type { Category, OfferKind, StampIcon } from "@/lib/db/json-types";

export type ApiBrand = {
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  accentColor: string;
  stampIcon: StampIcon;
  logoText: string;
  logoUrl: string | null;
  heroImageUrl: string | null;
};

export type ApiProgram = {
  id: string;
  name: string;
  summary: string;
  stampsRequired: number;
  rewardTitle: string;
  rewardValueCents: number;
};

export type ApiOffer = {
  id: string;
  kind: OfferKind;
  title: string;
  description: string;
  endsAt: string | null;
};

export type ApiMembershipSummary = {
  cardId: string;
  stamps: number;
  stampsRequired: number;
  rewardsAvailable: number;
};

export type ApiBusinessSummary = {
  id: string;
  slug: string;
  name: string;
  category: Category;
  tagline: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  distanceMeters: number | null;
  isOpenNow: boolean | null;
  todayHours: string | null;
  brand: ApiBrand;
  program: ApiProgram;
  activeOffer: ApiOffer | null;
  memberCount: number;
  isNew: boolean;
  membership: ApiMembershipSummary | null;
};

export type ApiDayHours = { day: number; opens: string | null; closes: string | null };

export type ApiBusinessDetail = ApiBusinessSummary & {
  description: string;
  phone: string | null;
  website: string | null;
  hours: ApiDayHours[];
  offers: ApiOffer[];
  terms: string;
};

export type ApiReward = {
  id: string;
  title: string;
  valueCents: number;
  earnedAt: string;
  expiresAt: string | null;
};

export type ApiCard = {
  id: string;
  businessId: string;
  business: ApiBusinessSummary;
  stamps: number;
  stampsRequired: number;
  rewardsAvailable: number;
  rewards: ApiReward[];
  lifetimeVisits: number;
  totalSavedCents: number;
  joinedAt: string;
  lastVisitAt: string | null;
  marketingOptIn: boolean;
  scanCode: string;
  latestMessage: { body: string; sentAt: string } | null;
  activeOffer: ApiOffer | null;
  walletPassAvailable: boolean;
  webCardUrl: string;
  nearbyPromotions: ApiNearbyPromotion[];
  /** This card's invite link; null when the business has referrals off or the card can't invite. */
  referral: ApiReferral | null;
};

/** A promotion the app should watch for: a few circles on the map, and when they count. */
export type ApiNearbyPromotion = {
  id: string;
  spots: Array<{ id: string; latitude: number; longitude: number; radiusMeters: number }>;
  /** null = any time. Hours are in `timeZone`; endHour 24 means midnight. */
  activeHours: { weekdays: number[]; startHour: number; endHour: number; timeZone: string } | null;
};

export type ApiReferral = {
  url: string;
  friendStamps: number;
  friendStartStamps: number;
  referrerStamps: number;
  friendsJoined: number;
  friendsRewarded: number;
};

export type ApiActivityType =
  | "join"
  | "stamp"
  | "reward_earned"
  | "redeem"
  | "adjust"
  | "offer"
  | "referral"
  | "other";

export type ApiActivityItem = {
  id: string;
  type: ApiActivityType;
  title: string;
  detail: string | null;
  stampsDelta: number;
  occurredAt: string;
};

export type ApiMessage = {
  id: string;
  cardId: string;
  businessId: string;
  businessName: string;
  kind: "transactional" | "marketing";
  body: string;
  sentAt: string;
  offer: ApiOffer | null;
  /** The app already showed this as a nearby alert, so it shouldn't notify about it again. */
  shownAsNearbyAlert: boolean;
};

export type ApiSavings = {
  currency: "CAD";
  totalSavedCents: number;
  thisMonthCents: number;
  rewardsRedeemed: number;
  byBusiness: Array<{ businessId: string; businessName: string; savedCents: number; rewardsRedeemed: number }>;
};

export type ApiTapOutcome =
  | "joined"
  | "stamped"
  | "reward_available"
  | "redeemed"
  | "cooldown"
  | "invalid"
  | "blocked";

export type ApiTapResult = {
  outcome: ApiTapOutcome;
  message: string;
  card: ApiCard | null;
  stampsEarned: number;
  rewardEarned: boolean;
  retryAfterSeconds: number | null;
  /** Set only for `reward_available`: pass it to POST /taps/complete. */
  tapSession: string | null;
};

export type ApiErrorCode =
  | "invalid_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "wallet_passes_unavailable"
  | "conflict"
  | "rate_limited"
  | "server_error";
