import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { cards } from "@/lib/db/schema";
import type { Card } from "@/lib/db/schema";
import { rewardInSentence } from "@/lib/domain/message-text";
import { addStamps, availableRewards, joinProgram, loadProgramContext, redeemReward } from "@/lib/services/cards";
import type { StampResult } from "@/lib/services/cards";
import { consumeTapSession, openTapSession, verifyTap } from "@/lib/services/taps";
import type { TapFailure, TapParams, TapProofKind } from "@/lib/services/taps";
import { DAY_MS, startOfZonedDay } from "@/lib/time";
import { serializeCardById } from "./data";
import type { ApiCaller } from "./http";
import type { SerializeOptions } from "./serializers";
import type { ApiCard, ApiTapOutcome, ApiTapResult } from "./types";

/** The tap key id and proof parameters inside a tap link, or null when it isn't one. */
export function parseTapUrl(raw: string): { publicId: string; params: TapParams } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const match = /^\/t\/([A-Za-z0-9_-]{1,64})\/?$/.exec(url.pathname);
  if (!match) return null;
  return {
    publicId: match[1],
    params: { k: url.searchParams.get("k"), e: url.searchParams.get("e"), c: url.searchParams.get("c") },
  };
}

const FAILURE_MESSAGES: Record<TapFailure, string> = {
  unknown_key: "This isn't a Loop tap link we recognize.",
  inactive_key: "This tap key has been switched off. Ask staff to scan your card instead.",
  invalid_code: "This code isn't valid. Scan the code on the counter again.",
  expired_code: "This code has expired. Scan the fresh code on the counter.",
  used_code: "This code was already used. Scan the fresh code on the counter.",
  replayed: "This tap was already used. Tap again at the counter.",
  bad_signature: "This tap couldn't be verified. Tap again at the counter.",
  proof_required: "This tap couldn't be verified. Tap again at the counter.",
};

function result(
  outcome: ApiTapOutcome,
  message: string,
  card: ApiCard | null,
  extra: Partial<
    Pick<ApiTapResult, "stampsEarned" | "rewardEarned" | "retryAfterSeconds" | "tapSession" | "becameVip">
  > = {},
): ApiTapResult {
  return {
    outcome,
    message,
    card,
    stampsEarned: extra.stampsEarned ?? 0,
    rewardEarned: extra.rewardEarned ?? false,
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
    tapSession: extra.tapSession ?? null,
    becameVip: extra.becameVip ?? false,
  };
}

type TapContext = { db: Db; caller: ApiCaller; now: Date; options: SerializeOptions };

async function stampOutcome(
  context: TapContext,
  card: Card,
  timezone: string,
  tap: { tapKeyId: string; proof: TapProofKind },
): Promise<ApiTapResult> {
  const { db, caller, now, options } = context;
  const stamped: StampResult = await addStamps(db, {
    cardId: card.id,
    source: "tap",
    tapKeyId: tap.tapKeyId,
    proof: tap.proof,
    enforceCooldown: true,
    now,
  });
  const fresh = await serializeCardById(db, card.id, caller, options);
  if (stamped.ok) {
    return result("stamped", stamped.message.body, fresh, {
      stampsEarned: stamped.earned,
      rewardEarned: stamped.rewardsEarned > 0,
      becameVip: stamped.becameVipCard,
    });
  }
  switch (stamped.reason) {
    case "cooldown":
      return result("cooldown", "You already collected a stamp here a moment ago.", fresh, {
        retryAfterSeconds: stamped.retryAfterSeconds,
      });
    case "daily_limit": {
      const tomorrow = startOfZonedDay(now, timezone).getTime() + DAY_MS;
      return result("cooldown", "You've reached today's stamp limit here. Come back tomorrow.", fresh, {
        retryAfterSeconds: Math.max(1, Math.ceil((tomorrow - now.getTime()) / 1000)),
      });
    }
    case "blocked":
      return result("blocked", "This card can't collect stamps here. Ask the staff for help.", fresh);
    case "not_found":
      return result("invalid", "We couldn't find your card. Try again.", null);
  }
}

/**
 * Handles a tap link opened in the app: verifies the tap, then joins, stamps, or (when
 * a reward is waiting) opens a short session so the customer can choose what to do.
 */
export async function handleTap(context: TapContext, rawUrl: string): Promise<ApiTapResult> {
  const { db, caller, now, options } = context;
  const parsed = parseTapUrl(rawUrl);
  if (!parsed) return result("invalid", "This isn't a Loop tap link.", null);

  const verified = await verifyTap(db, parsed.publicId, parsed.params, now);
  if (!verified.ok) return result("invalid", FAILURE_MESSAGES[verified.reason], null);
  const ctx = await loadProgramContext(db, verified.tapKey.businessId);
  if (!ctx || ctx.business.status !== "live") {
    return result("invalid", "This loyalty program isn't live yet.", null);
  }

  const [found] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.businessId, ctx.business.id), eq(cards.consumerId, caller.consumerId)))
    .limit(1);

  if (!found) {
    const joined = await joinProgram(db, {
      ctx,
      consumerId: caller.consumerId,
      source: "tap",
      isVisit: true,
      marketingOptIn: true,
      tapKeyId: verified.tapKey.id,
      now,
    });
    const card = await serializeCardById(db, joined.card.id, caller, options);
    return result("joined", joined.message?.body ?? `Welcome to ${ctx.business.name}.`, card, {
      stampsEarned: joined.card.stamps,
    });
  }

  // Someone who left and taps again gets their old card back, then carries on as a member.
  const existing = found.removedAt
    ? (
        await joinProgram(db, {
          ctx,
          consumerId: caller.consumerId,
          source: "tap",
          isVisit: true,
          marketingOptIn: found.marketingOptIn,
          tapKeyId: verified.tapKey.id,
          now,
        })
      ).card
    : found;

  if (existing.blockedAt) {
    const card = await serializeCardById(db, existing.id, caller, options);
    return result("blocked", "This card can't collect stamps here. Ask the staff for help.", card);
  }

  const waiting = await availableRewards(db, existing.id, now);
  if (waiting.length > 0) {
    const tapSession = await openTapSession(db, verified.tapKey, verified.proof, now);
    const card = await serializeCardById(db, existing.id, caller, options);
    return result(
      "reward_available",
      `Your ${rewardInSentence(waiting[0].title)} is ready. Use it now, or save it and collect a stamp?`,
      card,
      { tapSession },
    );
  }

  return stampOutcome(context, existing, ctx.business.timezone, {
    tapKeyId: verified.tapKey.id,
    proof: verified.proof,
  });
}

/** Finishes a tap that found a reward waiting: use the reward, or keep it and stamp. */
export async function completeTap(
  context: TapContext,
  tapSession: string,
  action: "redeem" | "stamp",
): Promise<ApiTapResult> {
  const { db, caller, now, options } = context;
  const session = await consumeTapSession(db, tapSession, now);
  if (!session) return result("invalid", "That tap has expired. Tap again at the counter.", null);
  const ctx = await loadProgramContext(db, session.businessId);
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.businessId, session.businessId), eq(cards.consumerId, caller.consumerId)))
    .limit(1);
  if (!ctx || !card || card.removedAt) return result("invalid", "We couldn't find your card. Tap again.", null);

  if (action === "stamp") {
    return stampOutcome(context, card, ctx.business.timezone, { tapKeyId: session.tapKeyId, proof: session.proof });
  }

  const redeemed = await redeemReward(db, { cardId: card.id, source: "tap", tapKeyId: session.tapKeyId, now });
  const fresh = await serializeCardById(db, card.id, caller, options);
  if (redeemed.ok) return result("redeemed", redeemed.message.body, fresh);
  if (redeemed.reason === "blocked") {
    return result("blocked", "This card can't be used here. Ask the staff for help.", fresh);
  }
  return result("invalid", "There's no reward to use on this card anymore.", fresh);
}
