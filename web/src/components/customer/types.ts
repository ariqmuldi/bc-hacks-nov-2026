// Shapes passed from the server to the customer-facing client components. Plain data
// only (no Dates), so they cross the server/client boundary and survive polling.
import type { CardDesign } from "@/lib/db/json-types";

export type BrandView = {
  businessId: string;
  name: string;
  slug: string;
  design: CardDesign;
  /** One-line pitch, e.g. "Buy 9, get your 10th coffee free". */
  rewardLine: string;
  rewardTitle: string;
  stampsRequired: number;
  welcomeStamps: number;
  /** True when the business runs a birthday automation, so asking for a birthday has a real purpose. */
  birthdayTreat: boolean;
  /** False while the business is still setting up or has paused its program. */
  live: boolean;
};

/** A friend's invite as a join screen shows it. Only the first name the inviter shared, if any. */
export type InviteOffer = {
  code: string;
  inviterName: string | null;
  /** Stamps the new card starts with (welcome + bonus). */
  startStamps: number;
  bonusStamps: number;
};

export type RewardView = { id: string; title: string; earnedAt: number; expiresAt: number | null };

export type OfferView = { title: string; description: string; endsAt: number | null };

export type CardView = {
  id: string;
  accessToken: string;
  scanCode: string;
  stamps: number;
  stampsRequired: number;
  rewardTitle: string;
  /** Earned, unused and unexpired rewards, oldest first. */
  rewards: RewardView[];
  /** Text in the card's offer area. */
  message: string | null;
  offer: OfferView | null;
  marketingOptIn: boolean;
  displayName: string | null;
  /** True once the customer gave a phone number or email to recover the card with. */
  hasBackup: boolean;
  inAppleWallet: boolean;
  inGoogleWallet: boolean;
  /** The customer left the program or deleted the pass. */
  removed: boolean;
  /** Changes whenever the card does; lets the live card notice updates while polling. */
  version: number;
};

/** Which wallets this server can actually issue passes for. */
export type WalletSupport = { apple: boolean; google: boolean };

export type DevicePlatform = "ios" | "android" | "desktop";

export type TapErrorReason =
  | "cooldown"
  | "daily_limit"
  | "inactive_key"
  | "expired_code"
  | "used_code"
  | "needs_tap"
  | "invalid_link"
  | "blocked"
  | "not_live"
  | "rate_limited"
  | "session_expired"
  | "unavailable";

export type TapPerk = { title: string; description: string };

/** Everything the tap screen can show, as returned by the tap server actions. */
export type TapState =
  | {
      status: "join";
      sessionId: string;
      /** A friend's invite this browser opened, when it applies at this business. */
      invite: InviteOffer | null;
    }
  | { status: "choose"; sessionId: string; card: CardView }
  | {
      status: "joined";
      card: CardView;
      /** True when someone who had left got their old card back, rather than a new one. */
      returning?: boolean;
    }
  | {
      status: "stamped";
      card: CardView;
      earned: number;
      bonusStamps: number;
      rewardsEarned: number;
      /** A stamp-changing offer that was applied to this visit. */
      offerTitle: string | null;
      /** A non-stamp perk (free item, discount) the customer should show staff. */
      perk: TapPerk | null;
      limitedByDailyMax: boolean;
    }
  | {
      status: "redeemed";
      card: CardView;
      rewardTitle: string;
      /** How long ago the server recorded the redemption when it answered, in ms. */
      redeemedAgoMs: number;
      /** Short code staff can match against the activity log. */
      code: string;
    }
  | { status: "error"; reason: TapErrorReason; retryAfterSeconds: number | null; card: CardView | null };

export type JoinDetails = {
  firstName: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  marketingOptIn: boolean;
};

export type JoinResult =
  | { ok: true; state: TapState }
  | { ok: false; message: string };

export type CounterState =
  | {
      ok: true;
      /** Absolute URL encoded in the QR code. */
      url: string;
      /** Epoch ms when the current code stops working. */
      expiresAt: number;
      serverNow: number;
      lastTap: { eventId: string; type: "join" | "stamp" | "redeem"; customer: string; stamps: number; at: number } | null;
    }
  | { ok: false; reason: "signed_out" | "inactive" | "not_found" };
