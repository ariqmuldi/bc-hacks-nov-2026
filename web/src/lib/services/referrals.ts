import "server-only";
import type { InviteOffer } from "@/components/customer/types";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { businesses, cards, events, programs, referrals, rewards } from "@/lib/db/schema";
import type { Card, Program } from "@/lib/db/schema";
import { adjustedMessage, referrerRewardMessage } from "@/lib/domain/message-text";
import {
  REFERRAL_CAP_WINDOW_DAYS,
  REFERRAL_VISIT_WINDOW_DAYS,
  checkInvite,
  clampReferralStamps,
  decidePayout,
  inviteUrl,
  joinStamps,
  normalizeReferralCode,
  referralsOffered,
} from "@/lib/domain/referrals";
import { applyAdjustment } from "@/lib/domain/stamps";
import { newId } from "@/lib/ids";
import { DAY_MS } from "@/lib/time";
import type { ProgramContext } from "./automations";
import { createEarnedRewards } from "./earned-rewards";
import { recordSentMessage } from "./messaging";

// Refer a friend (APP-13). The rules live in lib/domain/referrals.ts; this file does the
// database work. Joining and stamping (services/cards.ts) call into it inside their own
// transactions, so a referral is never half-applied.

export type InviteCard = { card: Card; ctx: ProgramContext };

/** The member's card behind an invite code, with its business and program. */
export async function cardByReferralCode(db: DbOrTx, rawCode: string | null | undefined): Promise<InviteCard | null> {
  const code = normalizeReferralCode(rawCode);
  if (!code) return null;
  const [found] = await db
    .select({ card: cards, business: businesses, program: programs })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .innerJoin(programs, eq(programs.id, cards.programId))
    .where(eq(cards.referralCode, code))
    .limit(1);
  if (!found) return null;
  return { card: found.card, ctx: { business: found.business, program: found.program } };
}


/**
 * The invite to show someone about to join `businessId`, or null when it wouldn't
 * apply: wrong business, switched off, the inviter's own phone, or an inviter who left.
 */
export async function inviteForJoin(
  db: DbOrTx,
  rawCode: string | null | undefined,
  businessId: string,
  joiningConsumerId: string | null,
): Promise<InviteOffer | null> {
  const found = await cardByReferralCode(db, rawCode);
  if (!found) return null;
  const check = checkInvite({
    program: found.ctx.program,
    businessId,
    joiningConsumerId: joiningConsumerId ?? "",
    inviter: inviterOf(found.card),
  });
  if (!check.ok) return null;
  // Someone who has, or had, a card here gets their own card back, never a bonus,
  // so don't promise them one.
  if (joiningConsumerId) {
    const [held] = await db
      .select({ id: cards.id })
      .from(cards)
      .where(and(eq(cards.businessId, businessId), eq(cards.consumerId, joiningConsumerId)))
      .limit(1);
    if (held) return null;
  }
  const split = joinStamps(
    found.ctx.program.welcomeStamps,
    found.ctx.program.referralFriendStamps,
    found.ctx.program.stampsRequired,
  );
  return {
    code: found.card.referralCode,
    inviterName: firstName(found.card.displayName),
    startStamps: split.total,
    bonusStamps: split.bonus,
  };
}

function inviterOf(card: Card) {
  return {
    consumerId: card.consumerId,
    businessId: card.businessId,
    removed: card.removedAt !== null,
    blocked: card.blockedAt !== null,
  };
}

/** Only the first word of a name the member gave the business, never anything else. */
function firstName(displayName: string | null): string | null {
  const first = displayName?.trim().split(/\s+/)[0];
  return first ? first.slice(0, 30) : null;
}

export type AcceptedInvite = {
  referrerCardId: string;
  /** Bonus promised to the friend, before it's fitted to the card length. */
  friendStamps: number;
  referrerStamps: number;
};

/** Checks an invite for a card about to be created. Call inside the join transaction. */
export async function acceptInvite(
  tx: DbOrTx,
  input: { ctx: ProgramContext; code: string | null | undefined; consumerId: string },
): Promise<AcceptedInvite | null> {
  const found = await cardByReferralCode(tx, input.code);
  if (!found) return null;
  const check = checkInvite({
    // The current program, not a stale copy, decides whether referrals are on.
    program: input.ctx.program,
    businessId: input.ctx.business.id,
    joiningConsumerId: input.consumerId,
    inviter: inviterOf(found.card),
  });
  if (!check.ok) return null;
  // Lock the inviter's card before the referral row points at it. Inserting that row
  // takes a shared key lock on the card, and two friends' joins each upgrading it to
  // pay the inviter would deadlock; taking the update lock first makes them queue.
  await tx.select({ id: cards.id }).from(cards).where(eq(cards.id, found.card.id)).for("update");
  return {
    referrerCardId: found.card.id,
    friendStamps: clampReferralStamps(input.ctx.program.referralFriendStamps),
    referrerStamps: clampReferralStamps(input.ctx.program.referralReferrerStamps),
  };
}

/** Records the referral for a friend's new card and logs their bonus. Call inside the join transaction. */
export async function recordReferral(
  tx: DbOrTx,
  input: {
    businessId: string;
    friendCardId: string;
    invite: AcceptedInvite;
    /** The bonus actually put on the card (after fitting it to the card length). */
    friendBonusGiven: number;
    source: "tap" | "qr" | "staff" | "app" | "system";
    now: Date;
  },
): Promise<string> {
  const referralId = newId("ref");
  await tx.insert(referrals).values({
    id: referralId,
    businessId: input.businessId,
    referrerCardId: input.invite.referrerCardId,
    friendCardId: input.friendCardId,
    status: "pending",
    friendStamps: input.friendBonusGiven,
    referrerStamps: input.invite.referrerStamps,
    createdAt: input.now,
    expiresAt: new Date(input.now.getTime() + REFERRAL_VISIT_WINDOW_DAYS * DAY_MS),
  });
  if (input.friendBonusGiven > 0) {
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: input.businessId,
      cardId: input.friendCardId,
      type: "referral_bonus",
      stampsDelta: input.friendBonusGiven,
      source: input.source,
      meta: { referralRole: "friend", referralId },
      createdAt: input.now,
    });
  }
  return referralId;
}

export type ReferralPayout = { referrerCardId: string; messageId: string | null };

/**
 * Stamps this inviter was actually paid for friends, counted from the inviter's own
 * log. A friend deleting their data removes the referral row, but never this, so it
 * can't be used to reset the monthly cap. Payouts that were undone don't count.
 */
async function payoutsSince(db: DbOrTx, inviterCardId: string, since: Date | null): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(events)
    .where(
      and(
        eq(events.cardId, inviterCardId),
        eq(events.type, "referral_bonus"),
        sql`${events.meta} ->> 'referralRole' = 'referrer'`,
        isNull(events.undoneAt),
        since ? gte(events.createdAt, since) : undefined,
      ),
    );
  return row?.n ?? 0;
}

/**
 * The friend just made an in-person visit. If they joined through an invite that is
 * still waiting, pay the inviter now, or record why not (cap reached, too late, the
 * inviter left). Call inside the visit's transaction; deliver the inviter's card after
 * it commits.
 */
export async function settleReferralOnVisit(tx: DbOrTx, friendCardId: string, now: Date): Promise<ReferralPayout | null> {
  const [referral] = await tx
    .select()
    .from(referrals)
    .where(and(eq(referrals.friendCardId, friendCardId), eq(referrals.status, "pending")))
    .for("update")
    .limit(1);
  if (!referral) return null;

  // The inviter's card is always older than the friend's, so locking friend then
  // inviter can never form a cycle with another visit doing the same.
  const [inviter] = await tx.select().from(cards).where(eq(cards.id, referral.referrerCardId)).for("update").limit(1);
  const [program] = inviter
    ? await tx.select().from(programs).where(eq(programs.id, inviter.programId)).limit(1)
    : [];
  const [business] = inviter
    ? await tx.select().from(businesses).where(eq(businesses.id, inviter.businessId)).limit(1)
    : [];
  const settle = (status: "rewarded" | "capped" | "expired") =>
    tx.update(referrals).set({ status, settledAt: now }).where(eq(referrals.id, referral.id));
  if (!inviter || !program || !business) {
    await settle("expired");
    return null;
  }

  const decision = decidePayout({
    now,
    expiresAt: referral.expiresAt,
    inviterRemoved: inviter.removedAt !== null,
    inviterBlocked: inviter.blockedAt !== null,
    rewardedRecently: await payoutsSince(
      tx,
      inviter.id,
      new Date(now.getTime() - REFERRAL_CAP_WINDOW_DAYS * DAY_MS),
    ),
  });
  if (decision !== "reward") {
    await settle(decision);
    return null;
  }
  await settle("rewarded");
  if (referral.referrerStamps <= 0) return null;

  const ctx: ProgramContext = { business, program };
  const outcome = applyAdjustment(inviter.stamps, referral.referrerStamps, program.stampsRequired);
  const [updated] = await tx
    .update(cards)
    .set({
      stamps: outcome.newStamps,
      lifetimeStamps: inviter.lifetimeStamps + outcome.appliedDelta,
      passUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(cards.id, inviter.id))
    .returning();
  await tx.insert(events).values({
    id: newId("evt"),
    businessId: inviter.businessId,
    cardId: inviter.id,
    type: "referral_bonus",
    stampsDelta: outcome.appliedDelta,
    source: "system",
    meta: { referralRole: "referrer", referralId: referral.id },
    createdAt: now,
  });
  await createEarnedRewards(tx, ctx, inviter.id, outcome.rewardsEarned, now, "system");
  const message = await recordSentMessage(tx, {
    businessId: inviter.businessId,
    cardId: inviter.id,
    body: referrerRewardMessage(
      outcome.appliedDelta,
      updated.stamps,
      program.stampsRequired,
      program.rewardTitle,
      outcome.rewardsEarned,
    ),
    kind: "transactional",
    now,
  });
  return { referrerCardId: inviter.id, messageId: message.id };
}

/**
 * Staff undid a friend's visit. If that visit is what paid their inviter, take the
 * payout back and let the friend's next real visit pay instead. Call inside the undo's
 * transaction; deliver the inviter's card after it commits.
 */
export async function reversePayoutForVisit(
  tx: DbOrTx,
  friendCardId: string,
  visitAt: Date,
  now: Date,
): Promise<ReferralPayout | null> {
  const [referral] = await tx
    .select()
    .from(referrals)
    .where(and(eq(referrals.friendCardId, friendCardId), eq(referrals.settledAt, visitAt)))
    .for("update")
    .limit(1);
  if (!referral) return null;
  await tx.update(referrals).set({ status: "pending", settledAt: null }).where(eq(referrals.id, referral.id));
  if (referral.status !== "rewarded") return null;

  const [bonus] = await tx
    .select()
    .from(events)
    .where(
      and(
        eq(events.cardId, referral.referrerCardId),
        eq(events.type, "referral_bonus"),
        isNull(events.undoneAt),
        sql`${events.meta} ->> 'referralId' = ${referral.id}`,
      ),
    )
    .limit(1);
  if (!bonus) return null;
  const [inviter] = await tx.select().from(cards).where(eq(cards.id, referral.referrerCardId)).for("update").limit(1);
  const [program] = inviter
    ? await tx.select().from(programs).where(eq(programs.id, inviter.programId)).limit(1)
    : [];
  if (!inviter || !program) return null;

  // Same as undoing a stamp: if the bonus completed the card, un-earn that reward too.
  let stamps = inviter.stamps - bonus.stampsDelta;
  while (stamps < 0) {
    const [reward] = await tx
      .select()
      .from(rewards)
      .where(
        and(
          eq(rewards.cardId, inviter.id),
          eq(rewards.source, "earned"),
          isNull(rewards.redeemedAt),
          isNull(rewards.voidedAt),
          gte(rewards.earnedAt, bonus.createdAt),
        ),
      )
      .orderBy(desc(rewards.earnedAt))
      .limit(1);
    if (!reward) {
      stamps = 0;
      break;
    }
    await tx.update(rewards).set({ voidedAt: now }).where(eq(rewards.id, reward.id));
    stamps += program.stampsRequired;
  }
  await tx
    .update(cards)
    .set({
      stamps,
      lifetimeStamps: Math.max(0, inviter.lifetimeStamps - bonus.stampsDelta),
      passUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(cards.id, inviter.id));
  await tx.update(events).set({ undoneAt: now }).where(eq(events.id, bonus.id));
  // The card still says a friend visited; replace that with where it stands now.
  const message = await recordSentMessage(tx, {
    businessId: inviter.businessId,
    cardId: inviter.id,
    body: adjustedMessage(stamps, program.stampsRequired),
    kind: "transactional",
    now,
  });
  return { referrerCardId: inviter.id, messageId: message.id };
}

export type ReferralStats = {
  code: string;
  /** Extra stamps a friend gets on top of the welcome stamp. */
  friendStamps: number;
  /** Stamps a friend's new card starts with. */
  friendStartStamps: number;
  /** Stamps this member gets when a friend first visits. */
  referrerStamps: number;
  friendsJoined: number;
  friendsRewarded: number;
};

export type ReferralSummary = ReferralStats & {
  /** The link to share: {baseUrl}/r/{code}. */
  url: string;
};

/** A card's invite terms and how it has done, or null when this card can't invite right now. */
export async function referralStats(db: DbOrTx, card: Card, program: Program): Promise<ReferralStats | null> {
  if (!referralsOffered(program) || card.removedAt || card.blockedAt) return null;
  const [counts] = await db
    .select({ joined: sql<number>`count(*)::int` })
    .from(referrals)
    .where(eq(referrals.referrerCardId, card.id));
  const split = joinStamps(program.welcomeStamps, program.referralFriendStamps, program.stampsRequired);
  return {
    code: card.referralCode,
    friendStamps: split.bonus,
    friendStartStamps: split.total,
    referrerStamps: clampReferralStamps(program.referralReferrerStamps),
    friendsJoined: counts?.joined ?? 0,
    friendsRewarded: await payoutsSince(db, card.id, null),
  };
}

/** {@link referralStats} plus the link to share. */
export async function referralSummary(
  db: DbOrTx,
  card: Card,
  program: Program,
  baseUrl: string,
): Promise<ReferralSummary | null> {
  const stats = await referralStats(db, card, program);
  return stats ? { ...stats, url: inviteUrl(baseUrl, stats.code) } : null;
}
