import "server-only";
import type { CardView, JoinDetails, TapErrorReason, TapState } from "@/components/customer/types";
import { isValidBirthday, redemptionCode } from "@/components/customer/tap-copy";
import type { Db } from "@/lib/db/client";
import type { Card } from "@/lib/db/schema";
import type { ProgramContext } from "./automations";
import {
  addStamps,
  availableRewards,
  consumerForDeviceToken,
  joinProgram,
  loadContextBySlug,
  loadProgramContext,
  redeemReward,
  registerDevice,
} from "./cards";
import type { StampResult } from "./cards";
import { findCardForConsumer, loadTapKeyContext, toCardView } from "./customer-view";
import { inviteForJoin } from "./referrals";
import { consumeTapSession, openTapSession, verifyTap } from "./taps";
import type { TapFailure, TapParams, TapProofKind } from "./taps";

// What happens when a customer's phone opens a tap link (PRD §7.1–7.3, TAP-02). The
// server actions in app/t and app/j are thin wrappers around these functions: they
// add the cookie, the rate limit and the clock, which keeps this part testable.

const FAILURE_REASONS: Record<TapFailure, TapErrorReason> = {
  unknown_key: "invalid_link",
  inactive_key: "inactive_key",
  invalid_code: "invalid_link",
  expired_code: "expired_code",
  used_code: "used_code",
  replayed: "used_code",
  bad_signature: "invalid_link",
  proof_required: "needs_tap",
};

function failure(reason: TapErrorReason, card: CardView | null = null, retryAfterSeconds: number | null = null): TapState {
  return { status: "error", reason, retryAfterSeconds, card };
}

async function stampState(db: Db, result: StampResult, ctx: ProgramContext, now: Date): Promise<TapState> {
  if (result.ok) {
    return {
      status: "stamped",
      card: await toCardView(db, result.card, ctx, now),
      earned: result.earned,
      bonusStamps: result.bonusStamps,
      rewardsEarned: result.rewardsEarned,
      offerTitle: result.offerApplied?.title ?? null,
      perk: result.perk,
      limitedByDailyMax: result.limitedByDailyMax,
    };
  }
  if (result.reason === "not_found") return failure("unavailable");
  const card = await toCardView(db, result.card, ctx, now);
  if (result.reason === "cooldown") return failure("cooldown", card, result.retryAfterSeconds);
  return failure(result.reason, card);
}

async function stamp(
  db: Db,
  card: Card,
  ctx: ProgramContext,
  tap: { tapKeyId: string; proof: TapProofKind },
  now: Date,
): Promise<TapState> {
  const result = await addStamps(db, {
    cardId: card.id,
    source: "tap",
    tapKeyId: tap.tapKeyId,
    proof: tap.proof,
    enforceCooldown: true,
    now,
  });
  return stampState(db, result, ctx, now);
}

/** A real code from this counter that can no longer be claimed: already used, or timed out. */
const SPENT_PROOF: ReadonlySet<TapFailure> = new Set(["used_code", "expired_code"]);

/**
 * The card this browser already holds at the tap key's business, if any. A reloaded
 * tap page re-posts a code that was used up the first time; showing the member their
 * card (and its "Add to Wallet" button) keeps that from being a dead end. Only the
 * browser's own card is ever returned, so this tells a stranger nothing.
 */
async function memberCardForKey(db: Db, key: string, deviceToken: string | null, now: Date): Promise<CardView | null> {
  const consumer = await consumerForDeviceToken(db, deviceToken);
  if (!consumer) return null;
  const found = await loadTapKeyContext(db, key);
  if (!found) return null;
  const card = await findCardForConsumer(db, found.business.id, consumer.consumerId);
  if (!card || card.removedAt) return null;
  return toCardView(db, card, { business: found.business, program: found.program }, now);
}

export type ClaimInput = {
  /** The tap key id from the URL path. */
  key: string;
  params: TapParams;
  /** The browser's device cookie, if it has one. */
  deviceToken: string | null;
  /** True for signed-in staff testing a program before it goes live. */
  allowNotLive: boolean;
  /** A friend's invite this browser opened earlier, if any (shown on the join screen). */
  referralCode?: string | null;
  now: Date;
};

/**
 * First step of every tap. Checks the tap is real (and uses up its one-time proof),
 * then works out what this customer needs: to join, to choose between their reward
 * and a stamp, or just a stamp.
 */
export async function claimTap(db: Db, input: ClaimInput): Promise<TapState> {
  const { now } = input;
  const verified = await verifyTap(db, input.key, input.params, now);
  if (!verified.ok) {
    const card = SPENT_PROOF.has(verified.reason) ? await memberCardForKey(db, input.key, input.deviceToken, now) : null;
    return failure(FAILURE_REASONS[verified.reason], card);
  }

  const ctx = await loadProgramContext(db, verified.tapKey.businessId);
  if (!ctx) return failure("unavailable");
  if (ctx.business.status !== "live" && !input.allowNotLive) return failure("not_live");

  const consumer = await consumerForDeviceToken(db, input.deviceToken);
  const card = consumer ? await findCardForConsumer(db, ctx.business.id, consumer.consumerId) : null;

  // Someone who left the program joins again (their old progress comes back).
  if (!card || card.removedAt) {
    // A returning member gets their old card back, so a friend's invite can't apply to them.
    const invite = card
      ? null
      : await inviteForJoin(db, input.referralCode, ctx.business.id, consumer?.consumerId ?? null);
    return { status: "join", sessionId: await openTapSession(db, verified.tapKey, verified.proof, now), invite };
  }
  if (card.blockedAt) return failure("blocked", await toCardView(db, card, ctx, now));

  const rewards = await availableRewards(db, card.id, now);
  if (rewards.length > 0) {
    return {
      status: "choose",
      sessionId: await openTapSession(db, verified.tapKey, verified.proof, now),
      card: await toCardView(db, card, ctx, now),
    };
  }
  return stamp(db, card, ctx, { tapKeyId: verified.tapKey.id, proof: verified.proof }, now);
}

export type JoinProfile = { displayName: string | null; birthdayMonth: number | null; birthdayDay: number | null };

/** Turns what the join form sent into what we store. Everything here is optional (SEC-09). */
export function joinProfile(details: JoinDetails): JoinProfile {
  const name = details.firstName.trim().replace(/\s+/g, " ").slice(0, 40);
  const birthdayOk =
    details.birthdayMonth !== null &&
    details.birthdayDay !== null &&
    isValidBirthday(details.birthdayMonth, details.birthdayDay);
  return {
    displayName: name.length > 0 ? name : null,
    birthdayMonth: birthdayOk ? details.birthdayMonth : null,
    birthdayDay: birthdayOk ? details.birthdayDay : null,
  };
}

async function ensureConsumer(
  db: Db,
  deviceToken: string | null,
): Promise<{ consumerId: string; newDeviceToken: string | null }> {
  const existing = await consumerForDeviceToken(db, deviceToken);
  if (existing) return { consumerId: existing.consumerId, newDeviceToken: null };
  const created = await registerDevice(db, { platform: "web" });
  return { consumerId: created.consumerId, newDeviceToken: created.deviceToken };
}

export type FlowResult = {
  state: TapState;
  /** Set when a device was created for this browser; the caller stores it in the cookie. */
  newDeviceToken: string | null;
  /** True when a friend's invite was used, so the caller can forget it. */
  referred?: boolean;
};

/** Joins the program after a verified tap. The tap counts as the first visit. */
export async function joinFromTap(
  db: Db,
  input: {
    sessionId: string;
    deviceToken: string | null;
    details: JoinDetails;
    /** A friend's invite this browser opened; applied only if the card is new. */
    referralCode?: string | null;
    now: Date;
  },
): Promise<FlowResult> {
  const { now } = input;
  const session = await consumeTapSession(db, input.sessionId, now);
  if (!session) return { state: failure("session_expired"), newDeviceToken: null };
  const ctx = await loadProgramContext(db, session.businessId);
  if (!ctx) return { state: failure("unavailable"), newDeviceToken: null };

  const { consumerId, newDeviceToken } = await ensureConsumer(db, input.deviceToken);
  const joined = await joinProgram(db, {
    ctx,
    consumerId,
    source: "tap",
    isVisit: true,
    marketingOptIn: input.details.marketingOptIn,
    ...joinProfile(input.details),
    tapKeyId: session.tapKeyId,
    referralCode: input.referralCode,
    now,
  });
  if (!joined.created) {
    // They had left and came back: the card is restored, and this visit earns its stamp.
    const state = await stamp(db, joined.card, ctx, { tapKeyId: session.tapKeyId, proof: session.proof }, now);
    // Too soon for another stamp (they left and returned the same day): they asked for
    // their card and have it back, so say that instead of showing a refusal.
    if (state.status === "error" && state.card && (state.reason === "cooldown" || state.reason === "daily_limit")) {
      return { state: { status: "joined", card: state.card, returning: true }, newDeviceToken };
    }
    return { state, newDeviceToken };
  }
  return {
    state: { status: "joined", card: await toCardView(db, joined.card, ctx, now) },
    newDeviceToken,
    referred: joined.referred,
  };
}

/** Second step for a customer with a reward waiting: use it now, or keep it and take the stamp. */
export async function completeTap(
  db: Db,
  input: { sessionId: string; action: "redeem" | "stamp"; deviceToken: string | null; now: Date },
): Promise<TapState> {
  const { now } = input;
  const session = await consumeTapSession(db, input.sessionId, now);
  if (!session) return failure("session_expired");
  const ctx = await loadProgramContext(db, session.businessId);
  const consumer = await consumerForDeviceToken(db, input.deviceToken);
  const card = ctx && consumer ? await findCardForConsumer(db, ctx.business.id, consumer.consumerId) : null;
  if (!ctx || !card) return failure("unavailable");
  if (card.blockedAt) return failure("blocked", await toCardView(db, card, ctx, now));

  if (input.action === "stamp") {
    return stamp(db, card, ctx, { tapKeyId: session.tapKeyId, proof: session.proof }, now);
  }
  const redeemed = await redeemReward(db, { cardId: card.id, source: "tap", tapKeyId: session.tapKeyId, now });
  if (!redeemed.ok) {
    // The reward went in the meantime (used in staff mode, or expired): the visit still earns its stamp.
    if (redeemed.reason === "no_reward") {
      return stamp(db, card, ctx, { tapKeyId: session.tapKeyId, proof: session.proof }, now);
    }
    return failure(redeemed.reason === "blocked" ? "blocked" : "unavailable");
  }
  return {
    status: "redeemed",
    card: await toCardView(db, redeemed.card, ctx, now),
    rewardTitle: redeemed.reward.title,
    redeemedAgoMs: 0,
    code: redemptionCode(redeemed.eventId),
  };
}

export type QrJoinResult =
  | { ok: true; accessToken: string; created: boolean; referred: boolean }
  | { ok: false; reason: "not_found" | "not_live" | "blocked" };

/**
 * Joins from the counter poster's QR code (TAP-05). There is no proof the customer is
 * at the counter, so this only ever joins: it is not a visit and can't add stamps.
 */
export async function joinByQr(
  db: Db,
  input: {
    slug: string;
    deviceToken: string | null;
    details: JoinDetails;
    allowNotLive: boolean;
    /** A friend's invite; applied only if the card is new. */
    referralCode?: string | null;
    now: Date;
  },
): Promise<{ result: QrJoinResult; newDeviceToken: string | null }> {
  const ctx = await loadContextBySlug(db, input.slug);
  if (!ctx) return { result: { ok: false, reason: "not_found" }, newDeviceToken: null };
  if (ctx.business.status !== "live" && !input.allowNotLive) {
    return { result: { ok: false, reason: "not_live" }, newDeviceToken: null };
  }
  const { consumerId, newDeviceToken } = await ensureConsumer(db, input.deviceToken);
  const joined = await joinProgram(db, {
    ctx,
    consumerId,
    source: "qr",
    isVisit: false,
    marketingOptIn: input.details.marketingOptIn,
    ...joinProfile(input.details),
    referralCode: input.referralCode,
    now: input.now,
  });
  if (joined.card.blockedAt) return { result: { ok: false, reason: "blocked" }, newDeviceToken };
  return {
    result: { ok: true, accessToken: joined.card.accessToken, created: joined.created, referred: joined.referred },
    newDeviceToken,
  };
}
