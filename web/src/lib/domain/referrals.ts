// Refer-a-friend rules (APP-13). Pure functions, so every rule is easy to test.
//
// A member shares an invite link for one business. A friend who is new to that
// business starts with bonus stamps. The member is paid once the friend makes a first
// in-person visit: customers are anonymous, so paying at sign-up would let anyone
// "invite" themselves from a private browser tab as often as they liked.
import { welcomeStampCount } from "./stamps";

/** Most bonus stamps a business can give either side of a referral. */
export const MAX_REFERRAL_STAMPS = 5;
/** A card is paid for at most this many friends in any rolling window... */
export const REFERRAL_CAP = 5;
/** ...of this many days. */
export const REFERRAL_CAP_WINDOW_DAYS = 30;
/** How long a friend has to make the first visit that pays the inviter. */
export const REFERRAL_VISIT_WINDOW_DAYS = 60;
/** How long a browser remembers an invite it opened before joining at the counter. */
export const REFERRAL_COOKIE_DAYS = 30;

/** Codes come from the app's readable alphabet, or from the database default (hex) for older cards. */
const CODE_PATTERN = /^[A-Z0-9]{6,16}$/;

/** Cleans up a code from a URL or cookie: trims, upper-cases, drops separators. Null when it can't be one. */
export function normalizeReferralCode(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]/g, "");
  return CODE_PATTERN.test(cleaned) ? cleaned : null;
}

/** The link a member shares. The code is public; it is not the card's access token. */
export function inviteUrl(baseUrl: string, code: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/r/${encodeURIComponent(code)}`;
}

/** Keeps a configured bonus within what the dashboard allows. */
export function clampReferralStamps(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_REFERRAL_STAMPS, Math.trunc(value)));
}

export type JoinStamps = {
  /** Welcome stamps, as any other new member gets. */
  welcome: number;
  /** Extra stamps for joining through a friend's invite. */
  bonus: number;
  total: number;
};

/**
 * Stamps a new card starts with. Like the welcome stamps on their own, joining never
 * fills the card: welcome plus bonus stops one short of a reward.
 */
export function joinStamps(welcomeStamps: number, friendBonus: number, stampsRequired: number): JoinStamps {
  const welcome = welcomeStampCount(welcomeStamps, stampsRequired);
  const room = Math.max(0, stampsRequired - 1 - welcome);
  const bonus = Math.min(clampReferralStamps(friendBonus), room);
  return { welcome, bonus, total: welcome + bonus };
}

export type ReferralProgram = {
  referralsEnabled: boolean;
  referralFriendStamps: number;
  referralReferrerStamps: number;
  welcomeStamps: number;
  stampsRequired: number;
};

/**
 * True when inviting would give at least one side something. The friend's bonus is
 * counted as it would really land: on a short card it may not fit at all.
 */
export function referralsOffered(program: ReferralProgram): boolean {
  if (!program.referralsEnabled) return false;
  const fitted = joinStamps(program.welcomeStamps, program.referralFriendStamps, program.stampsRequired).bonus;
  return fitted > 0 || clampReferralStamps(program.referralReferrerStamps) > 0;
}

export type InviterCard = { consumerId: string; businessId: string; removed: boolean; blocked: boolean };

export type InviteCheck =
  | { ok: true }
  | { ok: false; reason: "disabled" | "other_business" | "self" | "inviter_inactive" };

/** Whether an invite may be applied to someone joining this business. */
export function checkInvite(input: {
  program: ReferralProgram;
  businessId: string;
  joiningConsumerId: string;
  inviter: InviterCard;
}): InviteCheck {
  if (!referralsOffered(input.program)) return { ok: false, reason: "disabled" };
  if (input.inviter.businessId !== input.businessId) return { ok: false, reason: "other_business" };
  if (input.inviter.consumerId === input.joiningConsumerId) return { ok: false, reason: "self" };
  if (input.inviter.removed || input.inviter.blocked) return { ok: false, reason: "inviter_inactive" };
  return { ok: true };
}

export type PayoutDecision = "reward" | "capped" | "expired";

/**
 * What happens to a pending referral when the friend makes their first visit. Promises
 * already made are kept even if the business has since turned referrals off.
 */
export function decidePayout(input: {
  now: Date;
  expiresAt: Date;
  inviterRemoved: boolean;
  inviterBlocked: boolean;
  /** Referrals this inviter's card was paid for in the last REFERRAL_CAP_WINDOW_DAYS. */
  rewardedRecently: number;
}): PayoutDecision {
  if (input.now.getTime() > input.expiresAt.getTime()) return "expired";
  if (input.inviterRemoved || input.inviterBlocked) return "expired";
  if (input.rewardedRecently >= REFERRAL_CAP) return "capped";
  return "reward";
}
