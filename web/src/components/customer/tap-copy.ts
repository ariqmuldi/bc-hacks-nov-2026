// Wording and small decisions for the customer screens. Pure functions, shared by the
// server actions and the client components, and covered by tap-copy.test.ts.
import { lowerFirst } from "@/lib/format";
import type { CardView, DevicePlatform, JoinDetails, TapErrorReason, TapState, WalletSupport } from "./types";

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Days a birthday can fall on in a month (February allows the 29th). */
export function daysInMonth(month: number): number {
  if (month === 2) return 29;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidBirthday(month: number | null, day: number | null): boolean {
  if (month === null && day === null) return true;
  if (month === null || day === null) return false;
  return Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(day) && day >= 1 && day <= daysInMonth(month);
}

/** "+1 stamp", "+2 stamps". */
export function stampHeadline(earned: number): string {
  return `+${earned} stamp${earned === 1 ? "" : "s"}`;
}

/** What is left to do on the card, in one short line. */
export function progressLine(stamps: number, required: number, rewardTitle: string, rewardsAvailable: number): string {
  const reward = lowerFirst(rewardTitle.trim());
  const remaining = Math.max(0, required - stamps);
  if (rewardsAvailable > 0 && stamps === 0) return `Your ${reward} is ready`;
  if (remaining === 1) return `Just 1 more for your ${reward}`;
  return `${remaining} more for a ${reward}`;
}

const stampCount = (count: number) => `${count} stamp${count === 1 ? "" : "s"}`;

/** "Maya invited you" on a join screen opened from a friend's invite. */
export function inviteHeadline(inviterName: string | null): string {
  return `${inviterName ?? "A friend"} invited you`;
}

/** What the invite changes for the person joining. */
export function inviteDetail(startStamps: number, bonusStamps: number, welcomeStamps: number): string {
  if (bonusStamps <= 0) return "Join with their invite.";
  if (welcomeStamps <= 0) return `Your card starts with ${stampCount(startStamps)}, thanks to their invite.`;
  return `Your card starts with ${stampCount(startStamps)} instead of ${welcomeStamps}, thanks to their invite.`;
}

/** The share text that goes with an invite link. */
export function inviteShareText(businessName: string, friendStartStamps: number): string {
  return friendStartStamps > 0
    ? `Join me at ${businessName} on Loop. You'll start with ${stampCount(friendStartStamps)}.`
    : `Join me at ${businessName} on Loop.`;
}

/**
 * What each side of an invite gets, said plainly: the inviter is paid at the friend's
 * first visit, not when they sign up, so never promise it sooner.
 */
export function inviteOfferLine(friendStamps: number, referrerStamps: number): string {
  const extra = (count: number) => (count === 1 ? "an extra stamp" : `${count} extra stamps`);
  if (friendStamps > 0 && referrerStamps > 0) {
    return `They start with ${extra(friendStamps)}, and you get ${stampCount(referrerStamps)} when they first visit.`;
  }
  if (friendStamps > 0) return `They start with ${extra(friendStamps)}.`;
  if (referrerStamps > 0) return `You get ${stampCount(referrerStamps)} when they first visit.`;
  return "Share your link with them.";
}

/**
 * "2 friends joined · 1 bonus earned", or null before anyone used the link. Counts
 * payouts, not visits: a friend past the monthly cap can visit without paying out.
 */
export function inviteProgressLine(friendsJoined: number, friendsRewarded: number): string | null {
  if (friendsJoined <= 0) return null;
  const joined = `${friendsJoined} friend${friendsJoined === 1 ? "" : "s"} joined`;
  if (friendsRewarded <= 0) return joined;
  return `${joined} · ${friendsRewarded} ${friendsRewarded === 1 ? "bonus" : "bonuses"} earned`;
}

/** Index of the newest stamp on the card, or null when the card just reset. */
export function newestStampIndex(stamps: number): number | null {
  return stamps > 0 ? stamps - 1 : null;
}

/** A short code derived from the redemption's event id, e.g. "R-7K2M". */
export function redemptionCode(eventId: string): string {
  const tail = eventId.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase();
  return `R-${tail.padStart(4, "0")}`;
}

/** "just now", "12 seconds ago", "3 minutes ago". */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 3) return "just now";
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
}

/** After this long a redemption screen stops looking live, so an old tab can't be shown again. */
export const REDEMPTION_LIVE_MS = 5 * 60_000;

export function waitLabel(seconds: number): string {
  if (seconds < 60) return "less than a minute";
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export type ErrorCopy = {
  title: string;
  body: string;
  /** What staff can do about it, shown in a separate box. null when there's nothing to do. */
  staffHint: string | null;
  /** "wait" problems resolve on their own; "stop" ones need someone to act. */
  tone: "wait" | "stop";
};

export function errorCopy(
  reason: TapErrorReason,
  context: { businessName: string; retryAfterSeconds: number | null },
): ErrorCopy {
  switch (reason) {
    case "cooldown":
      return {
        title: "You already got your stamp",
        body: `You can collect another one in ${waitLabel(context.retryAfterSeconds ?? 60)}.`,
        staffHint: "Group order? Add the extra stamps in staff mode.",
        tone: "wait",
      };
    case "daily_limit":
      return {
        title: "That's the limit for today",
        body: "This card has reached its maximum stamps for one day. It resets tomorrow.",
        staffHint: null,
        tone: "wait",
      };
    case "inactive_key":
      return {
        title: "This tap key is switched off",
        body: "It may have been replaced or reported lost.",
        staffHint: "Use another tap key, or scan the customer's card in staff mode.",
        tone: "stop",
      };
    case "expired_code":
      return {
        title: "That code has expired",
        body: "Codes only work for a minute so they can't be copied.",
        staffHint: "Ask the customer to scan the code on the counter display again.",
        tone: "stop",
      };
    case "used_code":
      return {
        title: "This tap was already used",
        body: "Each tap works once, so a link can't be opened twice.",
        staffHint: "Tap the customer's phone again, or have them rescan the counter display.",
        tone: "stop",
      };
    case "needs_tap":
      return {
        title: "This link needs a fresh tap",
        body: "It only works when your phone is tapped at the counter.",
        staffHint: "Tap the customer's phone with the tap key.",
        tone: "stop",
      };
    case "invalid_link":
      return {
        title: "We don't recognize this tap",
        body: "The link may be incomplete or out of date.",
        staffHint: "Try the tap again, or scan the customer's card in staff mode.",
        tone: "stop",
      };
    case "blocked":
      return {
        title: "This card can't collect stamps here",
        body: `Please speak to the team at ${context.businessName}.`,
        staffHint: "The card is blocked in your dashboard under Customers.",
        tone: "stop",
      };
    case "not_live":
      return {
        title: "This program isn't live yet",
        body: `${context.businessName} is still setting up its card. Check back soon.`,
        staffHint: "Go live from your dashboard, or sign in to test before launch.",
        tone: "stop",
      };
    case "rate_limited":
      return {
        title: "Too many taps at once",
        body: `Give it ${waitLabel(context.retryAfterSeconds ?? 60)} and try again.`,
        staffHint: null,
        tone: "wait",
      };
    case "session_expired":
      return {
        title: "That took a little too long",
        body: "For safety, a tap only stays open for 5 minutes.",
        staffHint: "Tap the customer's phone again.",
        tone: "stop",
      };
    case "unavailable":
      return {
        title: "Something went wrong on our side",
        body: "Your card is safe. Please try the tap again.",
        staffHint: "If it keeps happening, scan the customer's card in staff mode.",
        tone: "stop",
      };
  }
}

export type SecondaryPrompt = "apple_wallet" | "google_wallet" | "backup" | "app";

/**
 * The one follow-up offered after a tap (TAP-09): a wallet pass when this server can
 * issue one for this phone and the card isn't in a wallet yet, then backing up the
 * card, then the app.
 */
export function pickSecondaryPrompt(
  card: Pick<CardView, "inAppleWallet" | "inGoogleWallet" | "hasBackup">,
  platform: DevicePlatform,
  wallets: WalletSupport,
): SecondaryPrompt {
  if (platform === "ios" && wallets.apple && !card.inAppleWallet) return "apple_wallet";
  if (platform === "android" && wallets.google && !card.inGoogleWallet) return "google_wallet";
  if (platform === "desktop") {
    if (wallets.apple && !card.inAppleWallet) return "apple_wallet";
    if (wallets.google && !card.inGoogleWallet) return "google_wallet";
  }
  if (!card.hasBackup) return "backup";
  return "app";
}

/**
 * Whether a first scan joins straight away, with no join screen: only on a phone we
 * can hand its wallet pass to, where the wallet's own "Add" sheet is the customer's
 * yes. Anywhere else the join screen stays, because it is how they get a web card.
 */
export function joinsWithoutAsking(platform: DevicePlatform, wallets: WalletSupport): boolean {
  return platform !== "desktop" && walletChoices(platform, wallets).length > 0;
}

/**
 * What we record for someone who joined without the join screen: nothing they didn't
 * choose. Offers stay off (they never saw the question, SEC-08) until they turn them
 * on from their card.
 */
export const UNASKED_JOIN: JoinDetails = { firstName: "", birthdayMonth: null, birthdayDay: null, marketingOptIn: false };

/**
 * Where to send a phone for its pass after a tap, or null to stay on the page. The
 * wallet opens whenever the tap ends with the customer holding their card: a first
 * join, someone who had left coming back, or a member's ordinary stamp (the sheet then
 * shows their pass with the new total). It does not depend on whether we think the
 * pass is installed: that can be out of date, and Wallet shows the pass it already
 * has instead of adding a second one. Refusals, the reward question and the
 * redemption screen open nothing. On a computer the customer picks a wallet themselves.
 */
export function passHandoffUrl(state: TapState, platform: DevicePlatform, wallets: WalletSupport): string | null {
  if (platform === "desktop") return null;
  if (state.status !== "joined" && state.status !== "stamped") return null;
  const wallet = walletChoices(platform, wallets)[0];
  return wallet ? walletUrl(wallet, state.card.accessToken) : null;
}

/**
 * Dead ends a customer without a card can leave by signing up through the poster link
 * (/j/<business>) instead of scanning again: the code or the join screen timed out, or
 * the page was reloaded after its code was used.
 */
export function joinRescue(reason: TapErrorReason): boolean {
  return reason === "session_expired" || reason === "used_code" || reason === "expired_code";
}

/** Order for "my cards": a reward waiting first, then fewest stamps to go. */
export function compareForWallet(
  a: Pick<CardView, "rewards" | "stamps" | "stampsRequired">,
  b: Pick<CardView, "rewards" | "stamps" | "stampsRequired">,
): number {
  const rewardDifference = Math.sign(b.rewards.length) - Math.sign(a.rewards.length);
  if (rewardDifference !== 0) return rewardDifference;
  return a.stampsRequired - a.stamps - (b.stampsRequired - b.stamps);
}

/** A tap link with only a key (no one-time proof) can be handed to the app; one-time links can't. */
export function appTapLink(tapUrl: string, hasOneTimeProof: boolean): string | null {
  if (hasOneTimeProof) return null;
  return `loop://tap?url=${encodeURIComponent(tapUrl)}`;
}

/** "Feb 18" style date for reward expiry, in the viewer's own locale and zone. */
export function shortDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" }).format(new Date(ms));
}

export type WalletKind = "apple" | "google";

/** Which "Add to Wallet" buttons to show: the phone's own wallet, or both on a computer. */
export function walletChoices(platform: DevicePlatform, wallets: WalletSupport): WalletKind[] {
  const choices: WalletKind[] = [];
  if (wallets.apple && platform !== "android") choices.push("apple");
  if (wallets.google && platform !== "ios") choices.push("google");
  return choices;
}

export function walletUrl(kind: WalletKind, accessToken: string): string {
  return kind === "apple" ? `/api/passes/${accessToken}` : `/api/google-wallet/save/${accessToken}`;
}

export const WALLET_LABELS: Record<WalletKind, string> = {
  apple: "Add to Apple Wallet",
  google: "Add to Google Wallet",
};

export type HistoryEvent = {
  type: string;
  stampsDelta: number;
  /** Title and detail as the business-facing log words them. */
  title: string;
  detail: string | null;
  rewardTitle: string | null;
  /** For a friend bonus: whether this card was the invited friend or the inviter. */
  referralRole?: "friend" | "referrer" | null;
};

/**
 * History lines as the customer should read them. The shared event wording is
 * written for the business ("Removed their card"), and manual changes carry staff's
 * internal reason, so those are reworded here and the reason is left out.
 */
export function customerHistoryText(event: HistoryEvent): { title: string; detail: string | null } {
  const count = Math.abs(event.stampsDelta);
  const stamps = `${count} stamp${count === 1 ? "" : "s"}`;
  const reward = event.rewardTitle ? lowerFirst(event.rewardTitle) : "reward";
  switch (event.type) {
    case "join":
      return { title: "You joined", detail: event.stampsDelta > 0 ? `Welcome ${stamps}` : null };
    case "reward_earned":
      return { title: `You earned a ${reward}`, detail: null };
    case "redeem":
      return { title: `You used a ${reward}`, detail: null };
    case "adjust":
      return {
        title: event.stampsDelta >= 0 ? `The team added ${stamps}` : `The team removed ${stamps}`,
        detail: null,
      };
    case "reward_granted":
      return { title: `The team added a ${reward}`, detail: null };
    case "reward_voided":
      return { title: `A ${reward} was removed`, detail: null };
    case "card_removed":
      return { title: "You left the program", detail: null };
    case "card_restored":
      return { title: "You came back", detail: null };
    case "opt_out":
      return { title: "You turned promotions off", detail: null };
    case "opt_in":
      return { title: "You turned promotions on", detail: null };
    case "referral_bonus":
      return event.referralRole === "referrer"
        ? { title: `A friend you invited visited: +${stamps}`, detail: null }
        : { title: `Friend's invite bonus: +${stamps}`, detail: null };
    default:
      return { title: event.title, detail: event.detail };
  }
}
