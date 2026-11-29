import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, notInArray, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/lib/db/client";
import type { CampaignVariant, OfferTemplate } from "@/lib/db/json-types";
import {
  businesses,
  campaigns,
  cardOffers,
  cards,
  events,
  messages,
  offers,
  programs,
  rateLimits,
  rewards,
  tapCodes,
  tapSessions,
} from "@/lib/db/schema";
import type { Business, Campaign, Card, Message, Program } from "@/lib/db/schema";
import { at } from "@/lib/db/sql";
import { CAMPAIGN_TEMPLATES } from "@/lib/domain/campaign-templates";
import { decideSend, isHoldout, pickVariant } from "@/lib/domain/guardrails";
import type { SkipReason } from "@/lib/domain/guardrails";
import { AT_RISK_MIN_DAYS, LAPSED_DAYS, VIP_MIN_VISITS_90D, VIP_TOP_SHARE } from "@/lib/domain/lifecycle";
import { renderTemplate, rewardInSentence } from "@/lib/domain/message-text";
import type { MessageVars } from "@/lib/domain/message-text";
import { newId } from "@/lib/ids";
import {
  DAY_MS,
  HOUR_MS,
  formatDayMonth,
  formatWeekday,
  hourInWindow,
  startOfZonedDay,
  zonedParts,
  zonedTimeToUtc,
} from "@/lib/time";
import { cardsInSegment } from "./customers";
import { queueCardDelivery } from "./delivery";
import { marketingSentLast7Days, recordSentMessage, recordUnsentMessage, setCardMessage } from "./messaging";

export type ProgramContext = { business: Business; program: Program };

/** Minimum time between two promotional automation messages to the same customer. */
export const AUTOMATION_SPACING_HOURS = 48;

export function messageVars(ctx: ProgramContext, card: Card, expiryDate: string | null = null): MessageVars {
  return {
    business: ctx.business.name,
    firstName: card.displayName?.trim().split(/\s+/)[0] ?? null,
    stamps: card.stamps,
    required: ctx.program.stampsRequired,
    reward: rewardInSentence(ctx.program.rewardTitle),
    expiryDate,
  };
}

/** Creates the template automations a business doesn't have yet (PRD §7.6 step 6). */
export async function ensureCampaignTemplates(
  tx: DbOrTx,
  business: Business,
  activate: "none" | "recommended",
): Promise<void> {
  const existing = await tx
    .select({ templateKey: campaigns.templateKey })
    .from(campaigns)
    .where(and(eq(campaigns.businessId, business.id), eq(campaigns.kind, "automation")));
  const have = new Set(existing.map((row) => row.templateKey));
  const missing = CAMPAIGN_TEMPLATES.filter((template) => !have.has(template.key));
  if (missing.length === 0) return;
  await tx.insert(campaigns).values(
    missing.map((template) => ({
      id: newId("cmp"),
      businessId: business.id,
      kind: "automation" as const,
      templateKey: template.key,
      name: template.name,
      description: template.description,
      status: activate === "recommended" && template.recommended ? ("active" as const) : ("paused" as const),
      messageKind: template.messageKind,
      trigger: template.trigger,
      audience: template.audience,
      variants: [{ id: "a", body: template.body, weight: 1 }],
      offerTemplate: template.offerTemplate,
      holdoutPercent: template.usesHoldout ? business.settings.holdoutPercent : 0,
      priority: template.priority,
      cooldownDays: template.cooldownDays,
      conversionWindowDays: business.settings.conversionWindowDays,
      createdBy: "template" as const,
    })),
  );
}

/** Switches the recommended automations on in one go. */
export async function activateRecommendedCampaigns(tx: DbOrTx, businessId: string, now: Date): Promise<void> {
  const keys = CAMPAIGN_TEMPLATES.filter((template) => template.recommended).map((template) => template.key);
  await tx
    .update(campaigns)
    .set({ status: "active", pausedReason: null, updatedAt: now })
    .where(
      and(eq(campaigns.businessId, businessId), eq(campaigns.kind, "automation"), inArray(campaigns.templateKey, keys)),
    );
}

async function activeTemplateCampaign(tx: DbOrTx, businessId: string, templateKey: string): Promise<Campaign | null> {
  const [campaign] = await tx
    .select()
    .from(campaigns)
    .where(
      and(
        eq(campaigns.businessId, businessId),
        eq(campaigns.kind, "automation"),
        eq(campaigns.templateKey, templateKey),
        eq(campaigns.status, "active"),
      ),
    )
    .limit(1);
  return campaign ?? null;
}

/**
 * Wording for a message that answers something the customer just did (joining,
 * earning a reward). Uses the business's own template when that automation is on.
 */
export async function transactionalText(
  tx: DbOrTx,
  ctx: ProgramContext,
  card: Card,
  templateKey: "welcome" | "reward_ready",
  fallback: string,
): Promise<{ body: string; campaignId: string | null; variantId: string | null }> {
  const campaign = await activeTemplateCampaign(tx, ctx.business.id, templateKey);
  if (!campaign) return { body: fallback, campaignId: null, variantId: null };
  const variant = pickVariant(card.id, campaign.id, campaign.variants);
  return { body: renderTemplate(variant.body, messageVars(ctx, card)), campaignId: campaign.id, variantId: variant.id };
}

// --- Offers handed out by campaigns ----------------------------------------------

async function campaignOffer(tx: DbOrTx, campaign: Campaign, template: OfferTemplate, now: Date) {
  const [existing] = await tx
    .select()
    .from(offers)
    .where(and(eq(offers.campaignId, campaign.id), eq(offers.active, true)))
    .orderBy(desc(offers.createdAt))
    .limit(1);
  if (
    existing &&
    existing.kind === template.kind &&
    existing.title === template.title &&
    existing.value === template.value
  ) {
    return existing;
  }
  if (existing) await tx.update(offers).set({ active: false }).where(eq(offers.id, existing.id));
  const [created] = await tx
    .insert(offers)
    .values({
      id: newId("off"),
      businessId: campaign.businessId,
      campaignId: campaign.id,
      title: template.title,
      description: template.description,
      kind: template.kind,
      value: template.value,
      scope: "targeted",
      startsAt: now,
      endsAt: null,
      limitPerCard: 1,
      active: true,
      createdAt: now,
    })
    .returning();
  return created;
}

function offerExpiry(campaign: Campaign, template: OfferTemplate, business: Business, now: Date): Date {
  if (template.validDays > 0) return new Date(now.getTime() + template.validDays * DAY_MS);
  const local = zonedParts(now, business.timezone);
  if (campaign.trigger.type === "time_window") {
    return zonedTimeToUtc(business.timezone, local.year, local.month, local.day, campaign.trigger.endHour);
  }
  return new Date(startOfZonedDay(now, business.timezone).getTime() + DAY_MS);
}

async function attachOffer(tx: DbOrTx, campaign: Campaign, card: Card, business: Business, now: Date) {
  const template = campaign.offerTemplate;
  if (!template) return null;
  const offer = await campaignOffer(tx, campaign, template, now);
  await tx.insert(cardOffers).values({
    id: newId("cof"),
    cardId: card.id,
    offerId: offer.id,
    businessId: campaign.businessId,
    assignedAt: now,
    expiresAt: offerExpiry(campaign, template, business, now),
  });
  return offer;
}

// --- Sending one campaign message to one card --------------------------------------

export type DispatchStatus = "sent" | "queued" | "holdout" | "skipped" | "duplicate" | "cooldown";
export type DispatchResult = {
  status: DispatchStatus;
  message: Message | null;
  /** Why it was skipped. Set even when the skip wasn't recorded (`recordsSkips: false`). */
  skipReason?: SkipReason;
};

type DispatchInput = {
  campaign: Campaign;
  ctx: ProgramContext;
  card: Card;
  now: Date;
  /** Identifies this trigger occurrence so it can never send twice. */
  dedupeKey: string;
  /** False only when the message answers something the customer just did. */
  respectQuietHours: boolean;
  /** What to do inside quiet hours: wait until they end (default), or skip it entirely. */
  duringQuietHours?: "defer" | "skip";
  /** False for nearby alerts, which the Loop app shows itself (see recordSentMessage). */
  updatesCard?: boolean;
  /**
   * False when skips must leave no trace. For nearby alerts a skipped row would log when a
   * named member was near a spot (PRD SEC-12), and a later walk-by that day can still send.
   */
  recordsSkips?: boolean;
  expiryDate?: string | null;
};

/**
 * Applies the guardrails (PRD §8.5) and either sends, queues until quiet hours end,
 * holds out, or skips. Call inside a transaction; push delivery happens after commit.
 */
export async function dispatchCampaignMessage(tx: DbOrTx, input: DispatchInput): Promise<DispatchResult> {
  const { campaign, ctx, card, now } = input;

  const [duplicate] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.dedupeKey, input.dedupeKey))
    .limit(1);
  if (duplicate) return { status: "duplicate", message: null };

  if (campaign.cooldownDays > 0) {
    const [recent] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.campaignId, campaign.id),
          eq(messages.cardId, card.id),
          inArray(messages.status, ["sent", "holdout", "queued"]),
          gte(messages.createdAt, new Date(now.getTime() - campaign.cooldownDays * DAY_MS)),
        ),
      )
      .limit(1);
    if (recent) return { status: "cooldown", message: null };
  }

  const variant = pickVariant(card.id, campaign.id, campaign.variants);
  const body = renderTemplate(variant.body, messageVars(ctx, card, input.expiryDate ?? null));
  const base = {
    businessId: ctx.business.id,
    cardId: card.id,
    campaignId: campaign.id,
    variantId: variant.id,
    kind: campaign.messageKind,
    body,
    dedupeKey: input.dedupeKey,
    now,
  };

  const decision = decideSend({
    kind: campaign.messageKind,
    marketingOptIn: card.marketingOptIn,
    removed: card.removedAt !== null,
    blocked: card.blockedAt !== null,
    marketingSentLast7Days:
      campaign.messageKind === "marketing" ? await marketingSentLast7Days(tx, card.id, now) : 0,
    capPerWeek: ctx.business.settings.marketingCapPerWeek,
    now,
    timeZone: ctx.business.timezone,
    quietHoursStart: ctx.business.settings.quietHoursStart,
    quietHoursEnd: ctx.business.settings.quietHoursEnd,
    respectQuietHours: input.respectQuietHours,
  });
  const skip = async (skipReason: SkipReason): Promise<DispatchResult> => {
    if (input.recordsSkips === false) return { status: "skipped", message: null, skipReason };
    const message = await recordUnsentMessage(tx, { ...base, status: "skipped", skipReason });
    return { status: "skipped", message, skipReason };
  };
  const overBudget = async (): Promise<boolean> => {
    if (campaign.weeklyBudgetCents === null || !campaign.offerTemplate) return false;
    const spent = await offerCostLast7Days(tx, campaign, ctx.program, now);
    return spent + estimatedOfferCostCents(campaign.offerTemplate, ctx.program) > campaign.weeklyBudgetCents;
  };
  // Messages that are pointless later (nearby alerts) skip quiet hours instead of waiting.
  const skipsQuietHours = input.duringQuietHours === "skip";

  if (decision.action === "skip") return skip(decision.reason);
  if (skipsQuietHours) {
    // Before the holdout, so the holdout group only has people who could have got it right now.
    if (decision.action === "defer") return skip("quiet_hours");
    if (await overBudget()) return skip("budget");
  }

  // Holdout comes after eligibility, so the holdout group is comparable to the people who got the message.
  if (campaign.messageKind === "marketing" && isHoldout(card.id, campaign.id, campaign.holdoutPercent)) {
    const message = await recordUnsentMessage(tx, { ...base, status: "holdout" });
    return { status: "holdout", message };
  }

  if (!skipsQuietHours && (await overBudget())) return skip("budget");

  if (decision.action === "defer") {
    const message = await recordUnsentMessage(tx, { ...base, status: "queued", scheduledFor: decision.until });
    return { status: "queued", message };
  }

  const offer = await attachOffer(tx, campaign, card, ctx.business, now);
  const message = await recordSentMessage(tx, { ...base, offerId: offer?.id ?? null, updatesCard: input.updatesCard });
  return { status: "sent", message };
}

/** Rough cost to the business of one person using an offer (AUTO-25). */
export function estimatedOfferCostCents(template: OfferTemplate, program: Program): number {
  const perStamp = program.rewardCostCents / Math.max(1, program.stampsRequired);
  switch (template.kind) {
    case "double_stamps":
      return Math.round(perStamp * program.stampsPerVisit);
    case "bonus_stamps":
      return Math.round(perStamp * template.value);
    case "percent_off":
      return Math.round((program.rewardValueCents * template.value) / 100);
    case "free_item":
    case "bogo":
      return program.rewardCostCents;
  }
}

async function offerCostLast7Days(tx: DbOrTx, campaign: Campaign, program: Program, now: Date): Promise<number> {
  if (!campaign.offerTemplate) return 0;
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(cardOffers)
    .innerJoin(offers, eq(offers.id, cardOffers.offerId))
    .where(and(eq(offers.campaignId, campaign.id), gte(cardOffers.assignedAt, new Date(now.getTime() - 7 * DAY_MS))));
  return (row?.count ?? 0) * estimatedOfferCostCents(campaign.offerTemplate, program);
}

// --- Triggers that fire the moment something happens --------------------------------

/** Automations triggered by a visit (currently the visit milestone). Returns messages to push. */
export async function fireVisitTriggers(tx: DbOrTx, ctx: ProgramContext, card: Card, now: Date): Promise<Message[]> {
  const active = await tx
    .select()
    .from(campaigns)
    .where(
      and(eq(campaigns.businessId, ctx.business.id), eq(campaigns.kind, "automation"), eq(campaigns.status, "active")),
    );
  const sent: Message[] = [];
  for (const campaign of active) {
    if (campaign.trigger.type !== "visit_milestone" || card.visitCount !== campaign.trigger.visits) continue;
    const result = await dispatchCampaignMessage(tx, {
      campaign,
      ctx,
      card,
      now,
      dedupeKey: `${campaign.id}:${card.id}:milestone`,
      respectQuietHours: false,
    });
    if (result.status === "sent" && result.message) sent.push(result.message);
  }
  return sent;
}

// --- Scheduled run ---------------------------------------------------------------------

type Candidate = { campaign: Campaign; card: Card; dedupeKey: string; expiryDate?: string | null };

function eligibleCards(businessId: string) {
  return and(eq(cards.businessId, businessId), isNull(cards.removedAt), isNull(cards.blockedAt));
}

async function findCandidates(db: Db, campaign: Campaign, ctx: ProgramContext, now: Date): Promise<Candidate[]> {
  const { business, program } = ctx;
  const trigger = campaign.trigger;
  const inactiveDays = sql<number>`(extract(epoch from (${at(now)} - coalesce(${cards.lastVisitAt}, ${cards.joinedAt}))) / 86400.0)`;
  const toCandidates = (list: Card[], key: (card: Card) => string): Candidate[] =>
    list.map((card) => ({ campaign, card, dedupeKey: `${campaign.id}:${card.id}:${key(card)}` }));

  switch (trigger.type) {
    case "at_risk": {
      const list = await db
        .select()
        .from(cards)
        .where(
          and(
            eligibleCards(business.id),
            isNotNull(cards.lastVisitAt),
            sql`${inactiveDays} >= greatest(${AT_RISK_MIN_DAYS}::float8, coalesce(${cards.avgGapDays}, 0) * 2)`,
            sql`${inactiveDays} < ${LAPSED_DAYS}`,
          ),
        );
      return toCandidates(list, (card) => `risk:${card.lastVisitAt?.getTime() ?? 0}`);
    }
    case "lapsed": {
      // Only people who crossed the line recently, so switching this on doesn't message years of old cards.
      const list = await db
        .select()
        .from(cards)
        .where(
          and(
            eligibleCards(business.id),
            sql`${inactiveDays} >= ${trigger.days}`,
            sql`${inactiveDays} < ${trigger.days + 30}`,
          ),
        );
      return toCandidates(list, (card) => `lapsed:${(card.lastVisitAt ?? card.joinedAt).getTime()}`);
    }
    case "stamps_from_reward": {
      const list = await db
        .select()
        .from(cards)
        .where(
          and(
            eligibleCards(business.id),
            sql`(${program.stampsRequired}::int - ${cards.stamps}) between 1 and ${trigger.remaining}`,
            isNotNull(cards.lastVisitAt),
            lte(cards.lastVisitAt, new Date(now.getTime() - 2 * DAY_MS)),
            gte(cards.lastVisitAt, new Date(now.getTime() - 21 * DAY_MS)),
          ),
        );
      return toCandidates(list, (card) => `close:${card.lifetimeStamps}`);
    }
    case "reward_expiring": {
      const list = await db
        .select({ card: cards, rewardId: rewards.id, expiresAt: rewards.expiresAt })
        .from(rewards)
        .innerJoin(cards, eq(cards.id, rewards.cardId))
        .where(
          and(
            eligibleCards(business.id),
            isNull(rewards.redeemedAt),
            isNull(rewards.voidedAt),
            isNotNull(rewards.expiresAt),
            gte(rewards.expiresAt, now),
            lte(rewards.expiresAt, new Date(now.getTime() + trigger.daysBefore * DAY_MS)),
          ),
        );
      return list.map(({ card, rewardId, expiresAt }) => ({
        campaign,
        card,
        dedupeKey: `${campaign.id}:${rewardId}:expiring`,
        expiryDate: expiresAt ? expiryLabel(expiresAt, now, business.timezone) : null,
      }));
    }
    case "birthday": {
      const local = zonedParts(now, business.timezone);
      const list = await db
        .select()
        .from(cards)
        .where(
          and(eligibleCards(business.id), eq(cards.birthdayMonth, local.month), eq(cards.birthdayDay, local.day)),
        );
      return toCandidates(list, () => `birthday:${local.year}`);
    }
    case "time_window": {
      const local = zonedParts(now, business.timezone);
      if (!trigger.weekdays.includes(local.weekday)) return [];
      if (!hourInWindow(local.hour, trigger.startHour, trigger.endHour)) return [];
      const list = await cardsInSegment(db, business, program, campaign.audience.segment, now);
      return toCandidates(
        list.filter((card) => card.blockedAt === null),
        () => `window:${local.year}-${local.month}-${local.day}`,
      );
    }
    case "became_vip": {
      const list = await db
        .select()
        .from(cards)
        .where(and(eligibleCards(business.id), eq(cards.isVip, true)));
      return toCandidates(list, () => "vip");
    }
    case "joined":
    case "reward_earned":
    case "visit_milestone":
    case "manual":
    // The Loop app sets these off when a member walks into a spot (triggerNearbyPromotion).
    case "nearby":
      return [];
  }
}

function expiryLabel(expiresAt: Date, now: Date, timeZone: string): string {
  const days = (expiresAt.getTime() - now.getTime()) / DAY_MS;
  if (days < 1) return "today";
  if (days < 6) return formatWeekday(expiresAt, timeZone);
  return formatDayMonth(expiresAt, timeZone);
}

/** Marks the top 10% of members by visits in the last 90 days as VIPs (DASH-05). */
export async function refreshVipFlags(db: Db, businessId: string, now: Date): Promise<void> {
  const since = new Date(now.getTime() - 90 * DAY_MS);
  const visits = await db
    .select({ cardId: events.cardId, count: sql<number>`count(*)::int` })
    .from(events)
    .innerJoin(cards, eq(cards.id, events.cardId))
    .where(
      and(
        eq(events.businessId, businessId),
        eq(events.isVisit, true),
        isNull(events.undoneAt),
        gte(events.createdAt, since),
        isNull(cards.removedAt),
      ),
    )
    .groupBy(events.cardId);
  const [total] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(cards)
    .where(and(eq(cards.businessId, businessId), isNull(cards.removedAt)));
  const slots = Math.max(1, Math.floor((total?.count ?? 0) * VIP_TOP_SHARE));
  const vipIds = visits
    .filter((row) => row.count >= VIP_MIN_VISITS_90D)
    .sort((a, b) => b.count - a.count)
    .slice(0, slots)
    .map((row) => row.cardId);

  await db
    .update(cards)
    .set({ isVip: false })
    .where(
      and(
        eq(cards.businessId, businessId),
        eq(cards.isVip, true),
        vipIds.length > 0 ? notInArray(cards.id, vipIds) : undefined,
      ),
    );
  if (vipIds.length > 0) {
    await db
      .update(cards)
      .set({ isVip: true })
      .where(and(eq(cards.businessId, businessId), inArray(cards.id, vipIds), eq(cards.isVip, false)));
  }
}

async function loadContext(db: DbOrTx, businessId: string): Promise<ProgramContext | null> {
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.id, businessId))
    .limit(1);
  return found ?? null;
}

/** Sends queued messages whose quiet hours are over, re-checking the guardrails first. */
export async function flushQueuedMessages(db: Db, now: Date): Promise<number> {
  const due = await db
    .select()
    .from(messages)
    .where(and(eq(messages.status, "queued"), lte(messages.scheduledFor, now)))
    .limit(500);
  let sent = 0;
  for (const queued of due) {
    const delivered = await db.transaction(async (tx) => {
      const ctx = await loadContext(tx, queued.businessId);
      const [card] = await tx.select().from(cards).where(eq(cards.id, queued.cardId)).limit(1);
      const [campaign] = queued.campaignId
        ? await tx.select().from(campaigns).where(eq(campaigns.id, queued.campaignId)).limit(1)
        : [];
      if (!ctx || !card) return false;
      const decision = decideSend({
        kind: queued.kind,
        marketingOptIn: card.marketingOptIn,
        removed: card.removedAt !== null,
        blocked: card.blockedAt !== null,
        marketingSentLast7Days: queued.kind === "marketing" ? await marketingSentLast7Days(tx, card.id, now) : 0,
        capPerWeek: ctx.business.settings.marketingCapPerWeek,
        now,
        timeZone: ctx.business.timezone,
        quietHoursStart: ctx.business.settings.quietHoursStart,
        quietHoursEnd: ctx.business.settings.quietHoursEnd,
        respectQuietHours: true,
      });
      if (decision.action === "defer") {
        await tx.update(messages).set({ scheduledFor: decision.until }).where(eq(messages.id, queued.id));
        return false;
      }
      if (decision.action === "skip" || (campaign && campaign.status !== "active" && campaign.kind === "automation")) {
        await tx
          .update(messages)
          .set({ status: "skipped", skipReason: decision.action === "skip" ? decision.reason : "campaign_paused" })
          .where(eq(messages.id, queued.id));
        return false;
      }
      const offer = campaign ? await attachOffer(tx, campaign, card, ctx.business, now) : null;
      await setCardMessage(tx, card.id, queued.body, now);
      await tx
        .update(messages)
        .set({ status: "sent", sentAt: now, offerId: offer?.id ?? null })
        .where(eq(messages.id, queued.id));
      return true;
    });
    if (delivered) {
      sent += 1;
      queueCardDelivery(queued.cardId, queued.id);
    }
  }
  return sent;
}

/** Pauses a campaign when too many recipients delete their card soon after its message (AUTO-24). */
export async function checkCampaignHealth(db: Db, now: Date): Promise<string[]> {
  const paused: string[] = [];
  const active = await db
    .select({ campaign: campaigns, business: businesses })
    .from(campaigns)
    .innerJoin(businesses, eq(businesses.id, campaigns.businessId))
    .where(and(eq(campaigns.status, "active"), eq(campaigns.messageKind, "marketing")));
  for (const { campaign, business } of active) {
    const since = new Date(now.getTime() - 14 * DAY_MS);
    const [stats] = await db
      .select({
        recipients: sql<number>`count(*)::int`,
        removed: sql<number>`count(*) filter (
          where ${cards.removedAt} is not null
            and ${cards.removedAt} >= ${messages.sentAt}
            and ${cards.removedAt} < ${messages.sentAt} + interval '48 hours'
        )::int`,
      })
      .from(messages)
      .innerJoin(cards, eq(cards.id, messages.cardId))
      .where(and(eq(messages.campaignId, campaign.id), eq(messages.status, "sent"), gte(messages.sentAt, since)));
    const recipients = stats?.recipients ?? 0;
    const removed = stats?.removed ?? 0;
    // Wait for a meaningful sample before judging a campaign.
    if (recipients < 20) continue;
    if ((removed / recipients) * 100 >= business.settings.removalPausePercent) {
      await db
        .update(campaigns)
        .set({
          status: "paused",
          pausedReason: `Paused automatically: ${removed} of ${recipients} recipients removed their card within 48 hours of this message.`,
          updatedAt: now,
        })
        .where(eq(campaigns.id, campaign.id));
      paused.push(campaign.id);
    }
  }
  return paused;
}

export type BroadcastSummary = { sent: number; queued: number; holdout: number; skipped: number };

/** Sends a one-off message to its audience now (AUTO-14). */
export async function sendBroadcast(db: Db, campaignId: string, now: Date): Promise<BroadcastSummary> {
  const summary: BroadcastSummary = { sent: 0, queued: 0, holdout: 0, skipped: 0 };
  const [campaign] = await db.select().from(campaigns).where(eq(campaigns.id, campaignId)).limit(1);
  if (!campaign || campaign.kind !== "broadcast") return summary;
  const ctx = await loadContext(db, campaign.businessId);
  if (!ctx) return summary;
  const audience = await cardsInSegment(db, ctx.business, ctx.program, campaign.audience.segment, now);
  for (const card of audience) {
    const result = await db.transaction((tx) =>
      dispatchCampaignMessage(tx, {
        campaign,
        ctx,
        card,
        now,
        dedupeKey: `${campaign.id}:${card.id}:broadcast`,
        respectQuietHours: true,
      }),
    );
    if (result.status === "sent") summary.sent += 1;
    else if (result.status === "queued") summary.queued += 1;
    else if (result.status === "holdout") summary.holdout += 1;
    else summary.skipped += 1;
    if (result.status === "sent" && result.message) queueCardDelivery(card.id, result.message.id);
  }
  await db.update(campaigns).set({ status: "sent", sentAt: now, lastRunAt: now, updatedAt: now }).where(eq(campaigns.id, campaign.id));
  return summary;
}

export type AutomationRunSummary = {
  businesses: number;
  sent: number;
  queued: number;
  holdout: number;
  skipped: number;
  flushed: number;
  broadcasts: number;
  pausedCampaigns: number;
};

/**
 * One pass of the automation engine: scheduled automations for every live business,
 * queued messages whose quiet hours ended, scheduled broadcasts, and health checks.
 * Safe to run as often as every minute; each trigger occurrence sends at most once.
 */
export async function runAutomations(db: Db, now: Date): Promise<AutomationRunSummary> {
  const summary: AutomationRunSummary = {
    businesses: 0,
    sent: 0,
    queued: 0,
    holdout: 0,
    skipped: 0,
    flushed: 0,
    broadcasts: 0,
    pausedCampaigns: 0,
  };

  const live = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.status, "live"));

  for (const ctx of live) {
    summary.businesses += 1;
    await refreshVipFlags(db, ctx.business.id, now);
    const active = await db
      .select()
      .from(campaigns)
      .where(
        and(eq(campaigns.businessId, ctx.business.id), eq(campaigns.kind, "automation"), eq(campaigns.status, "active")),
      );

    // "One message at a time" has to hold across runs too: without this, the automation
    // that lost out on priority this minute would simply send on the next run. Anyone who
    // got (or was held out of, or is queued for) a promotion recently is left alone.
    const recent = await db
      .select({ cardId: messages.cardId })
      .from(messages)
      .where(
        and(
          eq(messages.businessId, ctx.business.id),
          eq(messages.kind, "marketing"),
          inArray(messages.status, ["sent", "queued", "holdout"]),
          gte(messages.createdAt, new Date(now.getTime() - AUTOMATION_SPACING_HOURS * HOUR_MS)),
        ),
      );
    const recentlyMessaged = new Set(recent.map((row) => row.cardId));

    const byCard = new Map<string, Candidate[]>();
    for (const campaign of active) {
      for (const candidate of await findCandidates(db, campaign, ctx, now)) {
        // People who turned promotions off are simply not candidates for marketing
        // automations; logging a "skipped" row for them on every run would only add noise.
        if (campaign.messageKind === "marketing" && !candidate.card.marketingOptIn) continue;
        if (campaign.messageKind === "marketing" && recentlyMessaged.has(candidate.card.id)) continue;
        const list = byCard.get(candidate.card.id) ?? [];
        list.push(candidate);
        byCard.set(candidate.card.id, list);
      }
      await db.update(campaigns).set({ lastRunAt: now }).where(eq(campaigns.id, campaign.id));
    }

    for (const candidates of byCard.values()) {
      // One message at a time: the highest-priority automation that can go out wins (AUTO-21).
      candidates.sort((a, b) => b.campaign.priority - a.campaign.priority);
      for (const candidate of candidates) {
        const result = await db.transaction((tx) =>
          dispatchCampaignMessage(tx, {
            campaign: candidate.campaign,
            ctx,
            card: candidate.card,
            now,
            dedupeKey: candidate.dedupeKey,
            respectQuietHours: true,
            expiryDate: candidate.expiryDate,
          }),
        );
        if (result.status === "sent") {
          summary.sent += 1;
          if (result.message) queueCardDelivery(candidate.card.id, result.message.id);
        } else if (result.status === "queued") summary.queued += 1;
        else if (result.status === "holdout") summary.holdout += 1;
        else if (result.status === "skipped") summary.skipped += 1;
        if (result.status === "sent" || result.status === "queued" || result.status === "holdout") break;
      }
    }
  }

  summary.flushed = await flushQueuedMessages(db, now);

  const dueBroadcasts = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(and(eq(campaigns.kind, "broadcast"), eq(campaigns.status, "scheduled"), lte(campaigns.scheduledFor, now)));
  for (const broadcast of dueBroadcasts) {
    await sendBroadcast(db, broadcast.id, now);
    summary.broadcasts += 1;
  }

  summary.pausedCampaigns = (await checkCampaignHealth(db, now)).length;

  // Housekeeping for short-lived rows.
  const stale = new Date(now.getTime() - 6 * HOUR_MS);
  await db.delete(tapCodes).where(lt(tapCodes.expiresAt, stale));
  await db.delete(tapSessions).where(lt(tapSessions.expiresAt, stale));
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, stale));

  return summary;
}

export function defaultVariants(body: string): CampaignVariant[] {
  return [{ id: "a", body, weight: 1 }];
}
