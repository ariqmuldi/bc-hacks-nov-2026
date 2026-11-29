import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/lib/db/client";
import { campaigns, cards, messages } from "@/lib/db/schema";
import type { Campaign, Card, Message } from "@/lib/db/schema";
import { isInWeeklyWindow } from "@/lib/domain/promotion-triggers";
import { zonedParts } from "@/lib/time";
import { dispatchCampaignMessage } from "./automations";
import type { ProgramContext } from "./automations";
import { loadProgramContext } from "./cards";
import { isCardInSegment } from "./customers";

// Nearby promotions (PRD AUTO-05, APP-11). The Loop app watches the spots on the device and
// calls triggerNearbyPromotion when the member walks into one. Coordinates never reach us:
// the app only says which promotion fired, and the dashboard shows totals.

export type NearbySuppressReason =
  | "ended"
  | "outside_hours"
  | "not_in_audience"
  | "opted_out"
  | "card_removed"
  | "blocked"
  | "frequency_cap"
  | "budget"
  | "cooldown"
  | "duplicate"
  | "holdout"
  | "quiet_hours";

export type NearbyTriggerResult =
  | { status: "sent"; message: Message }
  | { status: "suppressed"; reason: NearbySuppressReason }
  | { status: "not_found" };

const isNearby = sql`${campaigns.trigger}->>'type' = 'nearby'`;

/** Nearby promotions that are switched on, for these businesses. */
export async function activeNearbyCampaigns(db: DbOrTx, businessIds: string[]): Promise<Campaign[]> {
  if (businessIds.length === 0) return [];
  return db
    .select()
    .from(campaigns)
    .where(
      and(
        inArray(campaigns.businessId, businessIds),
        eq(campaigns.kind, "automation"),
        eq(campaigns.status, "active"),
        isNearby,
      ),
    );
}

/** Whether this card should hear about this promotion right now, leaving out the time of day. */
async function isEligible(db: DbOrTx, ctx: ProgramContext, card: Card, campaign: Campaign, now: Date): Promise<boolean> {
  if (campaign.businessId !== card.businessId || ctx.business.status !== "live") return false;
  if (!card.marketingOptIn || card.removedAt || card.blockedAt) return false;
  const segment = campaign.audience.segment;
  if (segment === "all") return true;
  return isCardInSegment(db, ctx.business, ctx.program, segment, card.id, now);
}

/**
 * The nearby promotions the Loop app should watch for this card. Active hours are left to
 * the app, so it can stop watching outside them without asking again.
 */
export async function nearbyPromotionsForCard(
  db: DbOrTx,
  card: Card,
  now: Date,
  options: { ctx?: ProgramContext; candidates?: Campaign[] } = {},
): Promise<Campaign[]> {
  if (!card.marketingOptIn || card.removedAt || card.blockedAt) return [];
  const candidates = (options.candidates ?? (await activeNearbyCampaigns(db, [card.businessId]))).filter(
    (campaign) => campaign.businessId === card.businessId,
  );
  if (candidates.length === 0) return [];
  const ctx = options.ctx ?? (await loadProgramContext(db, card.businessId));
  if (!ctx) return [];
  const result: Campaign[] = [];
  for (const campaign of candidates) {
    if (await isEligible(db, ctx, card, campaign, now)) result.push(campaign);
  }
  return result;
}

/**
 * A member's phone walked into one of the promotion's spots. Runs the same guardrails as
 * every other promotion, except that quiet hours skip it (a nearby alert is pointless
 * later) and the card's offer area is left alone (the app shows the alert itself).
 */
export async function triggerNearbyPromotion(
  db: Db,
  input: { campaignId: string; consumerId: string; now: Date },
): Promise<NearbyTriggerResult> {
  const { now } = input;
  return db.transaction(async (tx): Promise<NearbyTriggerResult> => {
    const [campaign] = await tx.select().from(campaigns).where(eq(campaigns.id, input.campaignId)).limit(1);
    if (!campaign || campaign.trigger.type !== "nearby") return { status: "not_found" };
    const [card] = await tx
      .select()
      .from(cards)
      .where(
        and(
          eq(cards.businessId, campaign.businessId),
          eq(cards.consumerId, input.consumerId),
          isNull(cards.removedAt),
        ),
      )
      .limit(1);
    if (!card) return { status: "not_found" };

    const ctx = await loadProgramContext(tx, campaign.businessId);
    if (!ctx) return { status: "not_found" };
    if (campaign.status !== "active" || campaign.kind !== "automation" || ctx.business.status !== "live") {
      return { status: "suppressed", reason: "ended" };
    }
    const hours = campaign.trigger.activeHours;
    if (hours && !isInWeeklyWindow(hours, now, ctx.business.timezone)) {
      return { status: "suppressed", reason: "outside_hours" };
    }
    const segment = campaign.audience.segment;
    if (segment !== "all" && !(await isCardInSegment(tx, ctx.business, ctx.program, segment, card.id, now))) {
      return { status: "suppressed", reason: "not_in_audience" };
    }

    const local = zonedParts(now, ctx.business.timezone);
    const dedupeKey = `${campaign.id}:${card.id}:nearby:${local.year}-${local.month}-${local.day}`;

    // Already sent today: answer with the same message, so a phone that lost the response
    // (a timeout while backgrounded) can still show it. Nothing new is sent or counted.
    const [earlier] = await tx.select().from(messages).where(eq(messages.dedupeKey, dedupeKey)).limit(1);
    if (earlier?.status === "sent") return { status: "sent", message: earlier };
    if (earlier?.status === "holdout") return { status: "suppressed", reason: "holdout" };

    const result = await dispatchCampaignMessage(tx, {
      campaign,
      ctx,
      card,
      now,
      dedupeKey,
      respectQuietHours: true,
      duringQuietHours: "skip",
      updatesCard: false,
      // A stored skip would log when a named member was near a spot (PRD SEC-12).
      recordsSkips: false,
    });
    switch (result.status) {
      case "sent":
        return result.message ? { status: "sent", message: result.message } : { status: "not_found" };
      case "holdout":
      case "duplicate":
      case "cooldown":
        return { status: "suppressed", reason: result.status };
      case "queued":
        // Not reachable with duringQuietHours "skip", but never leave a nearby alert waiting.
        return { status: "suppressed", reason: "quiet_hours" };
      case "skipped":
        return {
          status: "suppressed",
          reason: isSuppressReason(result.skipReason) ? result.skipReason : "frequency_cap",
        };
    }
  });
}

const SKIP_REASONS: readonly NearbySuppressReason[] = [
  "opted_out",
  "card_removed",
  "blocked",
  "frequency_cap",
  "budget",
  "cooldown",
  "quiet_hours",
];

function isSuppressReason(value: string | null | undefined): value is NearbySuppressReason {
  return SKIP_REASONS.some((reason) => reason === value);
}
