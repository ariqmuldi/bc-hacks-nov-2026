import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Actor } from "@/lib/auth/dal";
import type { Db, DbOrTx } from "@/lib/db/client";
import type { EventMeta } from "@/lib/db/json-types";
import {
  auditLog,
  businesses,
  campaigns,
  cardOffers,
  cards,
  consumers,
  devices,
  events,
  messages,
  offers,
  programs,
  rewards,
} from "@/lib/db/schema";
import type { Card, Message, Offer, Reward } from "@/lib/db/schema";
import { offerChangesStamps } from "@/lib/domain/defaults";
import {
  adjustedMessage,
  joinMessage,
  redeemedMessage,
  referredJoinMessage,
  rewardGrantedMessage,
  rewardReadyMessage,
  stampMessage,
  stampWithBonusMessage,
} from "@/lib/domain/message-text";
import {
  applyAdjustment,
  computeStamps,
  cooldownRemainingSeconds,
  nextAverageGap,
} from "@/lib/domain/stamps";
import { joinStamps } from "@/lib/domain/referrals";
import { newId, newReferralCode, newScanCode, newSerial, randomToken, sha256 } from "@/lib/ids";
import { DAY_MS, MINUTE_MS, daysBetween, startOfZonedDay } from "@/lib/time";
import { fireVisitTriggers, transactionalText } from "./automations";
import type { ProgramContext } from "./automations";
import { queueCardDelivery } from "./delivery";
import { createEarnedRewards } from "./earned-rewards";
import { recordSentMessage } from "./messaging";
import { acceptInvite, recordReferral, reversePayoutForVisit, settleReferralOnVisit } from "./referrals";
import type { ReferralPayout } from "./referrals";

// --- Loading -------------------------------------------------------------------------

export async function loadProgramContext(db: DbOrTx, businessId: string): Promise<ProgramContext | null> {
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.id, businessId))
    .limit(1);
  return found ?? null;
}

export async function loadContextBySlug(db: DbOrTx, slug: string): Promise<ProgramContext | null> {
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.slug, slug))
    .limit(1);
  return found ?? null;
}

export async function availableRewards(db: DbOrTx, cardId: string, now: Date): Promise<Reward[]> {
  return db
    .select()
    .from(rewards)
    .where(
      and(
        eq(rewards.cardId, cardId),
        isNull(rewards.redeemedAt),
        isNull(rewards.voidedAt),
        or(isNull(rewards.expiresAt), gt(rewards.expiresAt, now)),
      ),
    )
    .orderBy(asc(rewards.earnedAt));
}

export type ActiveOffer = { offer: Offer; cardOfferId: string | null; expiresAt: Date | null };

/**
 * The offer that would apply to this card's next visit: one attached to the card by a
 * campaign first, otherwise a business-wide offer the card hasn't used up (PROG-06).
 */
export async function activeOfferForCard(db: DbOrTx, card: Card, now: Date): Promise<ActiveOffer | null> {
  const [targeted] = await db
    .select({ offer: offers, cardOfferId: cardOffers.id, expiresAt: cardOffers.expiresAt })
    .from(cardOffers)
    .innerJoin(offers, eq(offers.id, cardOffers.offerId))
    .where(
      and(
        eq(cardOffers.cardId, card.id),
        isNull(cardOffers.redeemedAt),
        or(isNull(cardOffers.expiresAt), gt(cardOffers.expiresAt, now)),
      ),
    )
    .orderBy(desc(cardOffers.assignedAt))
    .limit(1);
  if (targeted) return targeted;

  const open = await db
    .select()
    .from(offers)
    .where(
      and(
        eq(offers.businessId, card.businessId),
        eq(offers.scope, "everyone"),
        eq(offers.active, true),
        lte(offers.startsAt, now),
        or(isNull(offers.endsAt), gt(offers.endsAt, now)),
      ),
    )
    .orderBy(desc(offers.createdAt));
  for (const offer of open) {
    const [used] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(cardOffers)
      .where(and(eq(cardOffers.cardId, card.id), eq(cardOffers.offerId, offer.id)));
    if ((used?.count ?? 0) < offer.limitPerCard) return { offer, cardOfferId: null, expiresAt: offer.endsAt };
  }
  return null;
}

// --- Devices and consumers ---------------------------------------------------------------

/** Creates an anonymous consumer with one device and returns the raw device token (shown once). */
export async function registerDevice(
  db: DbOrTx,
  input: { platform: "web" | "ios" | "android"; pushToken?: string | null; appVersion?: string | null; consumerId?: string },
): Promise<{ deviceToken: string; consumerId: string; deviceId: string }> {
  const consumerId = input.consumerId ?? newId("con");
  if (!input.consumerId) await db.insert(consumers).values({ id: consumerId });
  const deviceToken = `ldt_${randomToken(32)}`;
  const deviceId = newId("dev");
  await db.insert(devices).values({
    id: deviceId,
    consumerId,
    tokenHash: sha256(deviceToken),
    platform: input.platform,
    pushToken: input.pushToken ?? null,
    appVersion: input.appVersion ?? null,
  });
  return { deviceToken, consumerId, deviceId };
}

export async function consumerForDeviceToken(
  db: DbOrTx,
  deviceToken: string | null | undefined,
): Promise<{ consumerId: string; deviceId: string } | null> {
  if (!deviceToken) return null;
  const [device] = await db
    .select({ id: devices.id, consumerId: devices.consumerId })
    .from(devices)
    .where(eq(devices.tokenHash, sha256(deviceToken)))
    .limit(1);
  if (!device) return null;
  return { consumerId: device.consumerId, deviceId: device.id };
}

// --- Joining ---------------------------------------------------------------------------------

export type JoinInput = {
  ctx: ProgramContext;
  consumerId: string;
  source: Card["source"];
  /** True when the customer is at the counter (tap or staff), so the join counts as a visit. */
  isVisit: boolean;
  marketingOptIn: boolean;
  displayName?: string | null;
  birthdayMonth?: number | null;
  birthdayDay?: number | null;
  tapKeyId?: string | null;
  actor?: Actor | null;
  /**
   * A friend's invite code (APP-13). Only a brand-new card can use it: someone who
   * has, or had, a card here joins as usual with no bonus for either side.
   */
  referralCode?: string | null;
  now: Date;
};

export type JoinResult = {
  card: Card;
  created: boolean;
  message: Message | null;
  /** True when the new card came from a friend's invite and got its bonus. */
  referred: boolean;
};

/** Gives the consumer a card at this business, with the welcome stamp applied (PROG-02). */
export async function joinProgram(db: Db, input: JoinInput): Promise<JoinResult> {
  const { ctx, now } = input;
  let payout: ReferralPayout | null = null;
  const result = await db.transaction(async (tx): Promise<JoinResult> => {
    const [existing] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.businessId, ctx.business.id), eq(cards.consumerId, input.consumerId)))
      .limit(1);
    if (existing) {
      if (existing.removedAt === null) return { card: existing, created: false, message: null, referred: false };
      const [restored] = await tx
        .update(cards)
        .set({ removedAt: null, passUpdatedAt: now, updatedAt: now })
        .where(eq(cards.id, existing.id))
        .returning();
      await tx.insert(events).values({
        id: newId("evt"),
        businessId: ctx.business.id,
        cardId: existing.id,
        type: "card_restored",
        source: eventSource(input.source),
        createdAt: now,
      });
      return { card: restored, created: false, message: null, referred: false };
    }

    const invite = input.referralCode
      ? await acceptInvite(tx, { ctx, code: input.referralCode, consumerId: input.consumerId })
      : null;
    const split = joinStamps(ctx.program.welcomeStamps, invite?.friendStamps ?? 0, ctx.program.stampsRequired);
    const stamps = split.total;
    const [card] = await tx
      .insert(cards)
      .values({
        id: newId("crd"),
        businessId: ctx.business.id,
        programId: ctx.program.id,
        consumerId: input.consumerId,
        serial: newSerial(),
        scanCode: newScanCode(),
        accessToken: randomToken(24),
        walletAuthToken: randomToken(24),
        referralCode: newReferralCode(),
        stamps,
        lifetimeStamps: stamps,
        visitCount: input.isVisit ? 1 : 0,
        lastVisitAt: input.isVisit ? now : null,
        joinedAt: now,
        source: invite ? "referral" : input.source,
        marketingOptIn: input.marketingOptIn,
        displayName: cleanName(input.displayName),
        birthdayMonth: input.birthdayMonth ?? null,
        birthdayDay: input.birthdayDay ?? null,
        passUpdatedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: ctx.business.id,
      cardId: card.id,
      type: "join",
      stampsDelta: split.welcome,
      isVisit: input.isVisit,
      tapKeyId: input.tapKeyId ?? null,
      staffId: input.actor?.type === "staff" ? input.actor.id : null,
      userId: input.actor?.type === "user" ? input.actor.id : null,
      source: eventSource(input.source),
      // Only the welcome stamps count toward the daily limit; the friend bonus is separate.
      meta: { baseStamps: split.welcome },
      createdAt: now,
    });
    if (invite) {
      await recordReferral(tx, {
        businessId: ctx.business.id,
        friendCardId: card.id,
        invite,
        friendBonusGiven: split.bonus,
        source: eventSource(input.source),
        now,
      });
      // Joining with a tap at the counter is itself the friend's first visit.
      if (input.isVisit) payout = await settleReferralOnVisit(tx, card.id, now);
    }
    // Only mention the bonus when one actually landed (a short card may have no room).
    const fallback =
      invite && split.bonus > 0
        ? referredJoinMessage(ctx.business.name, stamps, ctx.program.stampsRequired, ctx.program.rewardTitle)
      : joinMessage(ctx.business.name, stamps, ctx.program.stampsRequired, ctx.program.rewardTitle);
    const text = await transactionalText(tx, ctx, card, "welcome", fallback);
    const message = await recordSentMessage(tx, {
      businessId: ctx.business.id,
      cardId: card.id,
      body: text.body,
      kind: "transactional",
      campaignId: text.campaignId,
      variantId: text.variantId,
      now,
    });
    return {
      card: { ...card, currentMessage: message.body, currentMessageAt: now },
      created: true,
      message,
      referred: invite !== null,
    };
  });
  if (result.created) queueCardDelivery(result.card.id, result.message?.id ?? null);
  deliverPayout(payout);
  return result;
}

/** Pushes the inviter's updated card once the transaction that paid them has committed. */
function deliverPayout(payout: ReferralPayout | null): void {
  if (payout) queueCardDelivery(payout.referrerCardId, payout.messageId);
}

function eventSource(source: Card["source"]): "tap" | "qr" | "staff" | "app" | "system" {
  if (source === "tap" || source === "qr" || source === "staff" || source === "app") return source;
  return "system";
}

function cleanName(name: string | null | undefined): string | null {
  const trimmed = name?.trim().replace(/\s+/g, " ").slice(0, 60);
  return trimmed ? trimmed : null;
}

// --- Stamping ----------------------------------------------------------------------------------

export type StampRequest = {
  cardId: string;
  source: "tap" | "staff" | "app";
  /** Items in this visit; taps are always 1, staff mode allows group orders (TAP-11). */
  quantity?: number;
  amountCents?: number | null;
  tapKeyId?: string | null;
  proof?: EventMeta["proof"];
  actor?: Actor | null;
  /** Taps enforce the cooldown; a signed-in staff member can stamp a group order right away. */
  enforceCooldown: boolean;
  now: Date;
};

export type StampSuccess = {
  ok: true;
  card: Card;
  eventId: string;
  earned: number;
  baseStamps: number;
  bonusStamps: number;
  rewardsEarned: number;
  /** A stamp-changing offer that was applied. */
  offerApplied: { title: string; description: string } | null;
  /** A non-stamp perk (free item, discount) to hand over at the counter. */
  perk: { title: string; description: string } | null;
  message: Message;
  limitedByDailyMax: boolean;
};

export type StampFailure =
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "blocked"; card: Card }
  | { ok: false; reason: "cooldown"; card: Card; retryAfterSeconds: number }
  | { ok: false; reason: "daily_limit"; card: Card };

export type StampResult = StampSuccess | StampFailure;

export async function addStamps(db: Db, request: StampRequest): Promise<StampResult> {
  const { now } = request;
  const extraMessages: Message[] = [];
  let payout: ReferralPayout | null = null;
  const result = await db.transaction(async (tx): Promise<StampResult> => {
    const [card] = await tx.select().from(cards).where(eq(cards.id, request.cardId)).for("update").limit(1);
    if (!card) return { ok: false, reason: "not_found" };
    const ctx = await loadProgramContext(tx, card.businessId);
    if (!ctx) return { ok: false, reason: "not_found" };
    const { business, program } = ctx;
    if (card.blockedAt) return { ok: false, reason: "blocked", card };

    if (request.enforceCooldown) {
      const retryAfterSeconds = cooldownRemainingSeconds(card.lastVisitAt, program.cooldownMinutes, now);
      if (retryAfterSeconds > 0) return { ok: false, reason: "cooldown", card, retryAfterSeconds };
    }

    const dayStart = startOfZonedDay(now, business.timezone);
    const [today] = await tx
      .select({
        base: sql<number>`coalesce(sum(coalesce((${events.meta} ->> 'baseStamps')::int, ${events.stampsDelta})), 0)::int`,
      })
      .from(events)
      .where(
        and(
          eq(events.cardId, card.id),
          inArray(events.type, ["stamp", "join"]),
          isNull(events.undoneAt),
          gte(events.createdAt, dayStart),
        ),
      );

    const active = await activeOfferForCard(tx, card, now);
    const stampOffer = active && offerChangesStamps(active.offer.kind) ? active : null;
    const perkOffer = active && !offerChangesStamps(active.offer.kind) ? active : null;

    const outcome = computeStamps({
      currentStamps: card.stamps,
      stampsRequired: program.stampsRequired,
      stampsPerVisit: program.stampsPerVisit,
      quantity: request.quantity ?? 1,
      offer: stampOffer
        ? { kind: stampOffer.offer.kind, value: stampOffer.offer.value, title: stampOffer.offer.title }
        : null,
      baseStampsToday: today?.base ?? 0,
      dailyMaxStamps: program.dailyMaxStamps,
    });
    if (!outcome.ok) return { ok: false, reason: "daily_limit", card };

    const avgGapDays =
      card.lastVisitAt && card.visitCount > 0
        ? nextAverageGap(card.avgGapDays, card.visitCount, Math.max(0, daysBetween(card.lastVisitAt, now)))
        : card.avgGapDays;
    const [updated] = await tx
      .update(cards)
      .set({
        stamps: outcome.newStamps,
        lifetimeStamps: card.lifetimeStamps + outcome.earned,
        visitCount: card.visitCount + 1,
        avgGapDays,
        lastVisitAt: now,
        removedAt: null,
        passUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(cards.id, card.id))
      .returning();

    const eventId = newId("evt");
    const applied = stampOffer ?? perkOffer;
    await tx.insert(events).values({
      id: eventId,
      businessId: business.id,
      cardId: card.id,
      type: "stamp",
      stampsDelta: outcome.earned,
      amountCents: request.amountCents ?? null,
      isVisit: true,
      offerId: applied?.offer.id ?? null,
      tapKeyId: request.tapKeyId ?? null,
      staffId: request.actor?.type === "staff" ? request.actor.id : null,
      userId: request.actor?.type === "user" ? request.actor.id : null,
      source: request.source,
      meta: {
        baseStamps: outcome.baseStamps,
        bonusStamps: outcome.bonusStamps,
        quantity: request.quantity ?? 1,
        proof: request.proof,
        offerTitle: applied?.offer.title,
      },
      createdAt: now,
    });

    if (applied) {
      if (applied.cardOfferId) {
        await tx.update(cardOffers).set({ redeemedAt: now }).where(eq(cardOffers.id, applied.cardOfferId));
      } else {
        await tx.insert(cardOffers).values({
          id: newId("cof"),
          cardId: card.id,
          offerId: applied.offer.id,
          businessId: business.id,
          assignedAt: now,
          expiresAt: applied.expiresAt,
          redeemedAt: now,
        });
      }
      await tx.insert(events).values({
        id: newId("evt"),
        businessId: business.id,
        cardId: card.id,
        type: "offer_applied",
        offerId: applied.offer.id,
        source: request.source,
        meta: { offerTitle: applied.offer.title, bonusStamps: outcome.bonusStamps },
        createdAt: now,
      });
    }

    await createEarnedRewards(tx, ctx, card.id, outcome.rewardsEarned, now, request.source);
    await attributeConversion(tx, card.id, request.amountCents ?? business.avgOrderValueCents, now);

    let body: string;
    let campaignId: string | null = null;
    let variantId: string | null = null;
    if (outcome.rewardsEarned > 0) {
      const text = await transactionalText(tx, ctx, updated, "reward_ready", rewardReadyMessage(program.rewardTitle));
      body = text.body;
      campaignId = text.campaignId;
      variantId = text.variantId;
    } else if (outcome.bonusStamps > 0 && stampOffer) {
      body = stampWithBonusMessage(
        outcome.newStamps,
        program.stampsRequired,
        program.rewardTitle,
        outcome.bonusStamps,
        stampOffer.offer.title,
      );
    } else {
      body = stampMessage(outcome.newStamps, program.stampsRequired, program.rewardTitle);
    }
    const message = await recordSentMessage(tx, {
      businessId: business.id,
      cardId: card.id,
      body,
      kind: "transactional",
      campaignId,
      variantId,
      now,
    });
    extraMessages.push(...(await fireVisitTriggers(tx, ctx, updated, now)));
    // This is an in-person visit, so a friend who joined through an invite pays their inviter now.
    payout = await settleReferralOnVisit(tx, card.id, now);

    return {
      ok: true,
      card: { ...updated, currentMessage: body, currentMessageAt: now },
      eventId,
      earned: outcome.earned,
      baseStamps: outcome.baseStamps,
      bonusStamps: outcome.bonusStamps,
      rewardsEarned: outcome.rewardsEarned,
      offerApplied: stampOffer ? { title: stampOffer.offer.title, description: stampOffer.offer.description } : null,
      perk: perkOffer ? { title: perkOffer.offer.title, description: perkOffer.offer.description } : null,
      message,
      limitedByDailyMax: outcome.limitedByDailyMax,
    };
  });
  if (result.ok) {
    queueCardDelivery(result.card.id, extraMessages.at(-1)?.id ?? result.message.id);
    deliverPayout(payout);
  }
  return result;
}

/**
 * Credits this visit to the most recent campaign message (sent or held out) that is
 * still inside its conversion window. Holdout rows are credited the same way, which
 * is what makes the lift comparison fair (AUTO-17, AUTO-28).
 */
async function attributeConversion(tx: DbOrTx, cardId: string, amountCents: number, now: Date): Promise<void> {
  const recent = await tx
    .select({ message: messages, windowDays: campaigns.conversionWindowDays })
    .from(messages)
    .innerJoin(campaigns, eq(campaigns.id, messages.campaignId))
    .where(
      and(
        eq(messages.cardId, cardId),
        eq(messages.kind, "marketing"),
        inArray(messages.status, ["sent", "holdout"]),
        isNull(messages.convertedAt),
        gte(messages.createdAt, new Date(now.getTime() - 30 * DAY_MS)),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(5);
  for (const { message, windowDays } of recent) {
    const reference = message.sentAt ?? message.createdAt;
    if (now.getTime() - reference.getTime() <= windowDays * DAY_MS && now.getTime() >= reference.getTime()) {
      await tx
        .update(messages)
        .set({ convertedAt: now, conversionAmountCents: amountCents })
        .where(eq(messages.id, message.id));
      return;
    }
  }
}

// --- Redeeming -----------------------------------------------------------------------------------

export type RedeemRequest = {
  cardId: string;
  rewardId?: string;
  source: "tap" | "staff" | "dashboard";
  tapKeyId?: string | null;
  actor?: Actor | null;
  now: Date;
};

export type RedeemResult =
  | { ok: true; card: Card; reward: Reward; eventId: string; message: Message }
  | { ok: false; reason: "not_found" | "blocked" | "no_reward" };

/** Uses one reward, exactly once (SEC-04). The oldest reward goes first unless one is named. */
export async function redeemReward(db: Db, request: RedeemRequest): Promise<RedeemResult> {
  const { now } = request;
  const result = await db.transaction(async (tx): Promise<RedeemResult> => {
    const [card] = await tx.select().from(cards).where(eq(cards.id, request.cardId)).for("update").limit(1);
    if (!card) return { ok: false, reason: "not_found" };
    if (card.blockedAt) return { ok: false, reason: "blocked" };
    const ctx = await loadProgramContext(tx, card.businessId);
    if (!ctx) return { ok: false, reason: "not_found" };

    const available = await availableRewards(tx, card.id, now);
    const chosen = request.rewardId ? available.find((reward) => reward.id === request.rewardId) : available[0];
    if (!chosen) return { ok: false, reason: "no_reward" };

    const [reward] = await tx
      .update(rewards)
      .set({ redeemedAt: now })
      .where(and(eq(rewards.id, chosen.id), isNull(rewards.redeemedAt), isNull(rewards.voidedAt)))
      .returning();
    if (!reward) return { ok: false, reason: "no_reward" };

    const eventId = newId("evt");
    await tx.insert(events).values({
      id: eventId,
      businessId: card.businessId,
      cardId: card.id,
      type: "redeem",
      rewardId: reward.id,
      tapKeyId: request.tapKeyId ?? null,
      staffId: request.actor?.type === "staff" ? request.actor.id : null,
      userId: request.actor?.type === "user" ? request.actor.id : null,
      source: request.source,
      meta: { rewardTitle: reward.title, valueCents: reward.valueCents },
      createdAt: now,
    });
    const [updated] = await tx
      .update(cards)
      .set({ lastVisitAt: now, passUpdatedAt: now, updatedAt: now })
      .where(eq(cards.id, card.id))
      .returning();
    const message = await recordSentMessage(tx, {
      businessId: card.businessId,
      cardId: card.id,
      body: redeemedMessage(reward.title, updated.stamps, ctx.program.stampsRequired),
      kind: "transactional",
      now,
    });
    return { ok: true, card: { ...updated, currentMessage: message.body, currentMessageAt: now }, reward, eventId, message };
  });
  if (result.ok) queueCardDelivery(result.card.id, result.message.id);
  return result;
}

// --- Manual changes from the dashboard and staff mode (DASH-07) ------------------------------------

async function writeAudit(
  tx: DbOrTx,
  input: { businessId: string; actor: Actor; action: string; targetId: string; summary: string; now: Date },
): Promise<void> {
  await tx.insert(auditLog).values({
    id: newId("aud"),
    businessId: input.businessId,
    actorType: input.actor.type,
    actorId: input.actor.id,
    actorName: input.actor.name,
    action: input.action,
    targetType: "card",
    targetId: input.targetId,
    summary: input.summary,
    createdAt: input.now,
  });
}

export type AdjustResult =
  | { ok: true; card: Card; appliedDelta: number; rewardsEarned: number }
  | { ok: false; reason: "not_found" | "no_change" };

/** Adds or removes stamps by hand. A reason is required and the change is logged. */
export async function adjustStamps(
  db: Db,
  input: { businessId: string; cardId: string; delta: number; reason: string; actor: Actor; notify: boolean; now: Date },
): Promise<AdjustResult> {
  const { now } = input;
  let messageId: string | null = null;
  const result = await db.transaction(async (tx): Promise<AdjustResult> => {
    const [card] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.id, input.cardId), eq(cards.businessId, input.businessId)))
      .for("update")
      .limit(1);
    if (!card) return { ok: false, reason: "not_found" };
    const ctx = await loadProgramContext(tx, card.businessId);
    if (!ctx) return { ok: false, reason: "not_found" };

    const outcome = applyAdjustment(card.stamps, Math.trunc(input.delta), ctx.program.stampsRequired);
    if (outcome.appliedDelta === 0) return { ok: false, reason: "no_change" };
    const [updated] = await tx
      .update(cards)
      .set({
        stamps: outcome.newStamps,
        lifetimeStamps: Math.max(0, card.lifetimeStamps + outcome.appliedDelta),
        passUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(cards.id, card.id))
      .returning();
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: card.businessId,
      cardId: card.id,
      type: "adjust",
      stampsDelta: outcome.appliedDelta,
      staffId: input.actor.type === "staff" ? input.actor.id : null,
      userId: input.actor.type === "user" ? input.actor.id : null,
      source: input.actor.type === "staff" ? "staff" : "dashboard",
      reason: input.reason,
      createdAt: now,
    });
    await createEarnedRewards(tx, ctx, card.id, outcome.rewardsEarned, now, "dashboard");
    await writeAudit(tx, {
      businessId: card.businessId,
      actor: input.actor,
      action: "card.adjust",
      targetId: card.id,
      summary: `${outcome.appliedDelta > 0 ? "Added" : "Removed"} ${Math.abs(outcome.appliedDelta)} stamp${
        Math.abs(outcome.appliedDelta) === 1 ? "" : "s"
      }: ${input.reason}`,
      now,
    });
    // A reward the customer doesn't hear about is a reward they won't use, so an
    // adjustment that completes a card always says so, even when "notify" is off.
    if (input.notify || outcome.rewardsEarned > 0) {
      const body =
        outcome.rewardsEarned > 0
          ? rewardReadyMessage(ctx.program.rewardTitle)
          : adjustedMessage(outcome.newStamps, ctx.program.stampsRequired);
      const message = await recordSentMessage(tx, {
        businessId: card.businessId,
        cardId: card.id,
        body,
        kind: "transactional",
        now,
      });
      messageId = message.id;
    }
    return { ok: true, card: updated, appliedDelta: outcome.appliedDelta, rewardsEarned: outcome.rewardsEarned };
  });
  if (result.ok) queueCardDelivery(result.card.id, messageId);
  return result;
}

export type ResetResult =
  | { ok: true; card: Card; removedStamps: number; voidedRewards: number }
  | { ok: false; reason: "not_found" | "no_change" };

const RESET_REASON = "Card reset to 0";

/**
 * Starts a card over at 0 stamps with no rewards waiting, for a demo or a card that
 * was stamped by mistake. Each part is logged like its manual counterpart (an
 * adjustment and a voided reward), and the card's "Latest" line is replaced so the
 * pass doesn't keep saying how close the old total was.
 */
export async function resetCardStamps(
  db: Db,
  input: { businessId: string; cardId: string; actor: Actor; now: Date },
): Promise<ResetResult> {
  const { now, actor } = input;
  let messageId: string | null = null;
  const result = await db.transaction(async (tx): Promise<ResetResult> => {
    const [card] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.id, input.cardId), eq(cards.businessId, input.businessId)))
      .for("update")
      .limit(1);
    if (!card) return { ok: false, reason: "not_found" };
    const ctx = await loadProgramContext(tx, card.businessId);
    if (!ctx) return { ok: false, reason: "not_found" };

    const voided = await tx
      .update(rewards)
      .set({ voidedAt: now })
      .where(
        and(
          eq(rewards.cardId, card.id),
          isNull(rewards.redeemedAt),
          isNull(rewards.voidedAt),
          or(isNull(rewards.expiresAt), gt(rewards.expiresAt, now)),
        ),
      )
      .returning();
    if (card.stamps === 0 && voided.length === 0) return { ok: false, reason: "no_change" };

    const who = {
      staffId: actor.type === "staff" ? actor.id : null,
      userId: actor.type === "user" ? actor.id : null,
      source: actor.type === "staff" ? ("staff" as const) : ("dashboard" as const),
    };
    for (const reward of voided) {
      await tx.insert(events).values({
        id: newId("evt"),
        businessId: card.businessId,
        cardId: card.id,
        type: "reward_voided",
        rewardId: reward.id,
        ...who,
        reason: RESET_REASON,
        meta: { rewardTitle: reward.title },
        createdAt: now,
      });
    }
    if (card.stamps > 0) {
      await tx
        .update(cards)
        .set({ stamps: 0, lifetimeStamps: Math.max(0, card.lifetimeStamps - card.stamps), updatedAt: now })
        .where(eq(cards.id, card.id));
      await tx.insert(events).values({
        id: newId("evt"),
        businessId: card.businessId,
        cardId: card.id,
        type: "adjust",
        stampsDelta: -card.stamps,
        ...who,
        reason: RESET_REASON,
        createdAt: now,
      });
    }
    const message = await recordSentMessage(tx, {
      businessId: card.businessId,
      cardId: card.id,
      body: adjustedMessage(0, ctx.program.stampsRequired),
      kind: "transactional",
      now,
    });
    messageId = message.id;
    const [updated] = await tx
      .update(cards)
      .set({ passUpdatedAt: now, updatedAt: now })
      .where(eq(cards.id, card.id))
      .returning();
    const parts = [
      card.stamps > 0 ? `removed ${card.stamps} stamp${card.stamps === 1 ? "" : "s"}` : null,
      voided.length > 0 ? `voided ${voided.length} reward${voided.length === 1 ? "" : "s"}` : null,
    ].filter(Boolean);
    await writeAudit(tx, {
      businessId: card.businessId,
      actor,
      action: "card.reset",
      targetId: card.id,
      summary: `Reset the card to 0: ${parts.join(", ")}`,
      now,
    });
    return { ok: true, card: updated, removedStamps: card.stamps, voidedRewards: voided.length };
  });
  if (result.ok) queueCardDelivery(result.card.id, messageId);
  return result;
}

export async function grantReward(
  db: Db,
  input: { businessId: string; cardId: string; reason: string; actor: Actor; notify: boolean; now: Date },
): Promise<{ ok: true; reward: Reward } | { ok: false; reason: "not_found" }> {
  const { now } = input;
  let messageId: string | null = null;
  const result = await db.transaction(async (tx) => {
    const [card] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.id, input.cardId), eq(cards.businessId, input.businessId)))
      .limit(1);
    const ctx = card ? await loadProgramContext(tx, card.businessId) : null;
    if (!card || !ctx) return { ok: false as const, reason: "not_found" as const };
    const [reward] = await tx
      .insert(rewards)
      .values({
        id: newId("rwd"),
        cardId: card.id,
        businessId: card.businessId,
        title: ctx.program.rewardTitle,
        valueCents: ctx.program.rewardValueCents,
        costCents: ctx.program.rewardCostCents,
        source: "granted",
        earnedAt: now,
        expiresAt:
          ctx.program.rewardExpiryDays === null
            ? null
            : new Date(now.getTime() + ctx.program.rewardExpiryDays * DAY_MS),
      })
      .returning();
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: card.businessId,
      cardId: card.id,
      type: "reward_granted",
      rewardId: reward.id,
      staffId: input.actor.type === "staff" ? input.actor.id : null,
      userId: input.actor.type === "user" ? input.actor.id : null,
      source: input.actor.type === "staff" ? "staff" : "dashboard",
      reason: input.reason,
      meta: { rewardTitle: reward.title, valueCents: reward.valueCents },
      createdAt: now,
    });
    await tx.update(cards).set({ passUpdatedAt: now, updatedAt: now }).where(eq(cards.id, card.id));
    await writeAudit(tx, {
      businessId: card.businessId,
      actor: input.actor,
      action: "reward.grant",
      targetId: card.id,
      summary: `Granted a ${reward.title.toLowerCase()}: ${input.reason}`,
      now,
    });
    if (input.notify) {
      const message = await recordSentMessage(tx, {
        businessId: card.businessId,
        cardId: card.id,
        body: rewardGrantedMessage(reward.title),
        kind: "transactional",
        now,
      });
      messageId = message.id;
    }
    return { ok: true as const, reward };
  });
  if (result.ok) queueCardDelivery(input.cardId, messageId);
  return result;
}

export async function voidReward(
  db: Db,
  input: { businessId: string; rewardId: string; reason: string; actor: Actor; now: Date },
): Promise<{ ok: boolean }> {
  const { now } = input;
  let cardId: string | null = null;
  let messageId: string | null = null;
  const ok = await db.transaction(async (tx) => {
    const [reward] = await tx
      .update(rewards)
      .set({ voidedAt: now })
      .where(
        and(
          eq(rewards.id, input.rewardId),
          eq(rewards.businessId, input.businessId),
          isNull(rewards.redeemedAt),
          isNull(rewards.voidedAt),
        ),
      )
      .returning();
    if (!reward) return false;
    cardId = reward.cardId;
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: reward.businessId,
      cardId: reward.cardId,
      type: "reward_voided",
      rewardId: reward.id,
      staffId: input.actor.type === "staff" ? input.actor.id : null,
      userId: input.actor.type === "user" ? input.actor.id : null,
      source: input.actor.type === "staff" ? "staff" : "dashboard",
      reason: input.reason,
      meta: { rewardTitle: reward.title },
      createdAt: now,
    });
    // The card may still say the reward is ready or was added, so replace that text
    // with where the card stands now.
    const [card] = await tx.select().from(cards).where(eq(cards.id, reward.cardId)).limit(1);
    const ctx = await loadProgramContext(tx, reward.businessId);
    if (card && ctx) {
      const message = await recordSentMessage(tx, {
        businessId: reward.businessId,
        cardId: card.id,
        body: adjustedMessage(card.stamps, ctx.program.stampsRequired),
        kind: "transactional",
        now,
      });
      messageId = message.id;
    } else {
      await tx.update(cards).set({ passUpdatedAt: now, updatedAt: now }).where(eq(cards.id, reward.cardId));
    }
    await writeAudit(tx, {
      businessId: reward.businessId,
      actor: input.actor,
      action: "reward.void",
      targetId: reward.cardId,
      summary: `Voided a ${reward.title.toLowerCase()}: ${input.reason}`,
      now,
    });
    return true;
  });
  if (ok && cardId) queueCardDelivery(cardId, messageId);
  return { ok };
}

export const UNDO_WINDOW_MINUTES = 10;

export type UndoResult = { ok: true; card: Card } | { ok: false; reason: "not_found" | "too_late" | "not_undoable" };

/** Reverses a recent stamp or redemption (TAP-12). */
export async function undoEvent(
  db: Db,
  input: { businessId: string; eventId: string; actor: Actor; now: Date; ignoreWindow?: boolean },
): Promise<UndoResult> {
  const { now } = input;
  let payout: ReferralPayout | null = null;
  const result = await db.transaction(async (tx): Promise<UndoResult> => {
    const [event] = await tx
      .select()
      .from(events)
      .where(and(eq(events.id, input.eventId), eq(events.businessId, input.businessId)))
      .limit(1);
    if (!event || event.undoneAt) return { ok: false, reason: "not_found" };
    if (event.type !== "stamp" && event.type !== "redeem") return { ok: false, reason: "not_undoable" };
    if (!input.ignoreWindow && now.getTime() - event.createdAt.getTime() > UNDO_WINDOW_MINUTES * MINUTE_MS) {
      return { ok: false, reason: "too_late" };
    }
    const [card] = await tx.select().from(cards).where(eq(cards.id, event.cardId)).for("update").limit(1);
    const ctx = card ? await loadProgramContext(tx, card.businessId) : null;
    if (!card || !ctx) return { ok: false, reason: "not_found" };

    let updated: Card = card;
    if (event.type === "redeem") {
      if (event.rewardId) await tx.update(rewards).set({ redeemedAt: null }).where(eq(rewards.id, event.rewardId));
      [updated] = await tx
        .update(cards)
        .set({ passUpdatedAt: now, updatedAt: now })
        .where(eq(cards.id, card.id))
        .returning();
    } else {
      // Take the stamps back. If that stamp completed a card, un-earn the unused reward too.
      let stamps = card.stamps - event.stampsDelta;
      while (stamps < 0) {
        const [reward] = await tx
          .select()
          .from(rewards)
          .where(
            and(
              eq(rewards.cardId, card.id),
              eq(rewards.source, "earned"),
              isNull(rewards.redeemedAt),
              isNull(rewards.voidedAt),
              gte(rewards.earnedAt, event.createdAt),
            ),
          )
          .orderBy(desc(rewards.earnedAt))
          .limit(1);
        if (!reward) {
          stamps = 0;
          break;
        }
        await tx.update(rewards).set({ voidedAt: now }).where(eq(rewards.id, reward.id));
        stamps += ctx.program.stampsRequired;
      }
      const [previousVisit] = await tx
        .select({ createdAt: events.createdAt })
        .from(events)
        .where(
          and(eq(events.cardId, card.id), eq(events.isVisit, true), isNull(events.undoneAt), sql`${events.id} <> ${event.id}`),
        )
        .orderBy(desc(events.createdAt))
        .limit(1);
      [updated] = await tx
        .update(cards)
        .set({
          stamps,
          lifetimeStamps: Math.max(0, card.lifetimeStamps - event.stampsDelta),
          visitCount: Math.max(0, card.visitCount - 1),
          lastVisitAt: previousVisit?.createdAt ?? null,
          passUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(cards.id, card.id))
        .returning();
      if (event.offerId) {
        // Give the offer back so it applies to the customer's real next visit.
        await tx
          .update(cardOffers)
          .set({ redeemedAt: null })
          .where(
            and(eq(cardOffers.cardId, card.id), eq(cardOffers.offerId, event.offerId), eq(cardOffers.redeemedAt, event.createdAt)),
          );
      }
      // If this visit is what paid a friend's inviter, it no longer counts: take that back
      // so the friend's next real visit pays instead.
      payout = await reversePayoutForVisit(tx, card.id, event.createdAt, now);
    }
    await tx.update(events).set({ undoneAt: now }).where(eq(events.id, event.id));
    await writeAudit(tx, {
      businessId: card.businessId,
      actor: input.actor,
      action: "event.undo",
      targetId: card.id,
      summary: event.type === "redeem" ? "Undid a redemption" : `Undid a stamp (${event.stampsDelta})`,
      now,
    });
    return { ok: true, card: updated };
  });
  if (result.ok) {
    queueCardDelivery(result.card.id, null);
    deliverPayout(payout);
  }
  return result;
}

// --- Card settings ------------------------------------------------------------------------------------

/** The customer deleted the pass or left the program. Their history is kept for the business. */
export async function markCardRemoved(db: Db, cardId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const [card] = await tx.select().from(cards).where(eq(cards.id, cardId)).limit(1);
    if (!card || card.removedAt) return;
    await tx.update(cards).set({ removedAt: now, updatedAt: now }).where(eq(cards.id, cardId));
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: card.businessId,
      cardId,
      type: "card_removed",
      source: "system",
      createdAt: now,
    });
  });
}

export async function setMarketingOptIn(db: Db, cardId: string, optIn: boolean, now: Date): Promise<Card | null> {
  return db.transaction(async (tx) => {
    const [card] = await tx.select().from(cards).where(eq(cards.id, cardId)).limit(1);
    if (!card) return null;
    if (card.marketingOptIn === optIn) return card;
    const [updated] = await tx
      .update(cards)
      .set({ marketingOptIn: optIn, updatedAt: now })
      .where(eq(cards.id, cardId))
      .returning();
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: card.businessId,
      cardId,
      type: optIn ? "opt_in" : "opt_out",
      source: "system",
      createdAt: now,
    });
    return updated;
  });
}

export async function updateCardProfile(
  db: DbOrTx,
  cardId: string,
  profile: {
    displayName?: string | null;
    birthdayMonth?: number | null;
    birthdayDay?: number | null;
    phone?: string | null;
    email?: string | null;
  },
  now: Date,
): Promise<void> {
  const changes: Partial<typeof cards.$inferInsert> = { updatedAt: now };
  if (profile.displayName !== undefined) {
    changes.displayName = cleanName(profile.displayName);
    changes.passUpdatedAt = now;
  }
  if (profile.birthdayMonth !== undefined) changes.birthdayMonth = profile.birthdayMonth;
  if (profile.birthdayDay !== undefined) changes.birthdayDay = profile.birthdayDay;
  if (profile.phone !== undefined) changes.phone = profile.phone?.trim() || null;
  if (profile.email !== undefined) changes.email = profile.email?.trim().toLowerCase() || null;
  await db.update(cards).set(changes).where(eq(cards.id, cardId));
}
