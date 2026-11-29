import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { Actor } from "@/lib/auth/dal";
import type { Db, DbOrTx } from "@/lib/db/client";
import { SEGMENTS } from "@/lib/db/json-types";
import type { CampaignTrigger, CampaignVariant, OfferTemplate, Segment } from "@/lib/db/json-types";
import { auditLog, campaigns, cards, messages } from "@/lib/db/schema";
import type { Business, Campaign, Program } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { DAY_MS } from "@/lib/time";
import { sendBroadcast } from "./automations";
import type { BroadcastSummary } from "./automations";
import { cardsInSegment, notNearbyCampaign } from "./customers";

async function audit(
  tx: DbOrTx,
  input: { businessId: string; actor: Actor; action: string; campaignId: string; summary: string; now: Date },
): Promise<void> {
  await tx.insert(auditLog).values({
    id: newId("aud"),
    businessId: input.businessId,
    actorType: input.actor.type,
    actorId: input.actor.id,
    actorName: input.actor.name,
    action: input.action,
    targetType: "campaign",
    targetId: input.campaignId,
    summary: input.summary,
    createdAt: input.now,
  });
}

/** A campaign, but only if it belongs to this business. */
export async function getCampaign(db: DbOrTx, businessId: string, campaignId: string): Promise<Campaign | null> {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.businessId, businessId)))
    .limit(1);
  return campaign ?? null;
}

/** Switches an automation on or off. Turning it on clears any automatic pause. */
export async function setAutomationActive(
  db: Db,
  input: { businessId: string; campaignId: string; active: boolean; actor: Actor; now: Date },
): Promise<Campaign | null> {
  return db.transaction(async (tx) => {
    const campaign = await getCampaign(tx, input.businessId, input.campaignId);
    if (!campaign || campaign.kind !== "automation" || campaign.status === "archived") return null;
    const status = input.active ? "active" : "paused";
    if (campaign.status === status && !campaign.pausedReason) return campaign;
    const [updated] = await tx
      .update(campaigns)
      .set({ status, pausedReason: null, updatedAt: input.now })
      .where(eq(campaigns.id, campaign.id))
      .returning();
    await audit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: input.active ? "campaign.activate" : "campaign.pause",
      campaignId: campaign.id,
      summary: `Turned ${input.active ? "on" : "off"} the ${campaign.name} automation`,
      now: input.now,
    });
    return updated;
  });
}

export type CampaignSettings = {
  variants: CampaignVariant[];
  offerTemplate: OfferTemplate | null;
  holdoutPercent: number;
  priority: number;
  cooldownDays: number;
  weeklyBudgetCents: number | null;
};

/** Keeps campaign settings inside sane bounds no matter what a form sends. */
export function cleanCampaignSettings(input: CampaignSettings, messageKind: "transactional" | "marketing"): CampaignSettings {
  const variants = input.variants
    .map((variant, index) => ({
      id: variant.id || String.fromCharCode(97 + index),
      body: variant.body.trim(),
      weight: Math.max(0, Math.min(100, Math.round(variant.weight))),
    }))
    .filter((variant) => variant.body.length > 0)
    .slice(0, 4);
  if (variants.length > 0 && variants.every((variant) => variant.weight === 0)) variants[0].weight = 1;
  return {
    variants,
    offerTemplate: input.offerTemplate
      ? {
          kind: input.offerTemplate.kind,
          title: input.offerTemplate.title.trim().slice(0, 40),
          description: input.offerTemplate.description.trim().slice(0, 140),
          value: Math.max(0, Math.min(100, Math.round(input.offerTemplate.value))),
          validDays: Math.max(0, Math.min(90, Math.round(input.offerTemplate.validDays))),
        }
      : null,
    // Messages that answer the customer's own action are never held back.
    holdoutPercent: messageKind === "marketing" ? Math.max(0, Math.min(50, Math.round(input.holdoutPercent))) : 0,
    priority: Math.max(0, Math.min(100, Math.round(input.priority))),
    cooldownDays: Math.max(0, Math.min(3650, Math.round(input.cooldownDays))),
    weeklyBudgetCents:
      input.weeklyBudgetCents === null ? null : Math.max(0, Math.min(10_000_00, Math.round(input.weeklyBudgetCents))),
  };
}

export async function updateCampaignSettings(
  db: Db,
  input: { businessId: string; campaignId: string; settings: CampaignSettings; actor: Actor; now: Date },
): Promise<{ ok: true; campaign: Campaign } | { ok: false; reason: "not_found" | "no_message" | "locked" }> {
  return db.transaction(async (tx) => {
    const campaign = await getCampaign(tx, input.businessId, input.campaignId);
    if (!campaign) return { ok: false as const, reason: "not_found" as const };
    if (campaign.kind === "broadcast" && campaign.status === "sent") {
      return { ok: false as const, reason: "locked" as const };
    }
    const settings = cleanCampaignSettings(input.settings, campaign.messageKind);
    if (settings.variants.length === 0) return { ok: false as const, reason: "no_message" as const };
    const [updated] = await tx
      .update(campaigns)
      .set({ ...settings, updatedAt: input.now })
      .where(eq(campaigns.id, campaign.id))
      .returning();
    await audit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "campaign.update",
      campaignId: campaign.id,
      summary: `Edited the ${campaign.name} ${campaign.kind === "automation" ? "automation" : "broadcast"}`,
      now: input.now,
    });
    return { ok: true as const, campaign: updated };
  });
}

/** Sends every future recipient the winning wording by giving it all the weight (AUTO-18). */
export async function promoteVariant(
  db: Db,
  input: { businessId: string; campaignId: string; variantId: string; actor: Actor; now: Date },
): Promise<Campaign | null> {
  return db.transaction(async (tx) => {
    const campaign = await getCampaign(tx, input.businessId, input.campaignId);
    if (!campaign || !campaign.variants.some((variant) => variant.id === input.variantId)) return null;
    const variants = campaign.variants.map((variant) => ({
      ...variant,
      weight: variant.id === input.variantId ? 1 : 0,
    }));
    const [updated] = await tx
      .update(campaigns)
      .set({ variants, updatedAt: input.now })
      .where(eq(campaigns.id, campaign.id))
      .returning();
    await audit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "campaign.promote_variant",
      campaignId: campaign.id,
      summary: `Sent everyone version ${input.variantId.toUpperCase()} of ${campaign.name}`,
      now: input.now,
    });
    return updated;
  });
}

// --- Broadcasts (AUTO-14) ------------------------------------------------------------------------

export type NewBroadcast = {
  name: string;
  segment: Segment;
  variants: CampaignVariant[];
  offerTemplate: OfferTemplate | null;
  holdoutPercent: number;
  /** null = a draft that is sent by hand. */
  scheduledFor: Date | null;
};

export async function createBroadcast(
  db: Db,
  input: { business: Business; broadcast: NewBroadcast; actor: Actor; createdBy?: "user" | "ai"; now: Date },
): Promise<{ ok: true; campaign: Campaign } | { ok: false; reason: "no_message" }> {
  const { business, broadcast, now } = input;
  const settings = cleanCampaignSettings(
    {
      variants: broadcast.variants,
      offerTemplate: broadcast.offerTemplate,
      holdoutPercent: broadcast.holdoutPercent,
      priority: 50,
      cooldownDays: 0,
      weeklyBudgetCents: null,
    },
    "marketing",
  );
  if (settings.variants.length === 0) return { ok: false, reason: "no_message" };
  const campaign = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(campaigns)
      .values({
        id: newId("cmp"),
        businessId: business.id,
        kind: "broadcast",
        name: broadcast.name.trim().slice(0, 60) || "Broadcast",
        status: broadcast.scheduledFor ? "scheduled" : "draft",
        messageKind: "marketing",
        trigger: { type: "manual" },
        audience: { segment: broadcast.segment },
        variants: settings.variants,
        offerTemplate: settings.offerTemplate,
        holdoutPercent: settings.holdoutPercent,
        cooldownDays: 0,
        conversionWindowDays: business.settings.conversionWindowDays,
        scheduledFor: broadcast.scheduledFor,
        createdBy: input.createdBy ?? "user",
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await audit(tx, {
      businessId: business.id,
      actor: input.actor,
      action: "campaign.create",
      campaignId: created.id,
      summary: broadcast.scheduledFor
        ? `Scheduled the broadcast "${created.name}"`
        : `Drafted the broadcast "${created.name}"`,
      now,
    });
    return created;
  });
  return { ok: true, campaign };
}

// --- Automations the owner builds (promotion builder) ---------------------------------------------

export type NewAutomation = {
  name: string;
  /** Only time windows read this; every other trigger picks its own people. */
  segment: Segment;
  trigger: CampaignTrigger;
  variants: CampaignVariant[];
  offerTemplate: OfferTemplate | null;
  holdoutPercent: number;
  priority: number;
  cooldownDays: number;
  /** false saves it switched off. */
  active: boolean;
};

/** A promotion that runs on its own whenever its trigger fires. Always marketing, so every guardrail applies. */
export async function createAutomation(
  db: Db,
  input: { business: Business; automation: NewAutomation; actor: Actor; now: Date },
): Promise<{ ok: true; campaign: Campaign } | { ok: false; reason: "no_message" | "bad_trigger" }> {
  const { business, automation, now } = input;
  const type = automation.trigger.type;
  // Card updates answer something the customer did and are looked up by template; manual means a broadcast.
  if (type === "joined" || type === "reward_earned" || type === "manual") return { ok: false, reason: "bad_trigger" };
  const settings = cleanCampaignSettings(
    {
      variants: automation.variants,
      offerTemplate: automation.offerTemplate,
      holdoutPercent: automation.holdoutPercent,
      priority: automation.priority,
      cooldownDays: automation.cooldownDays,
      weeklyBudgetCents: null,
    },
    "marketing",
  );
  if (settings.variants.length === 0) return { ok: false, reason: "no_message" };
  // Weekly and nearby promotions reach an audience the owner picks; event triggers pick their own people.
  const picksAudience = type === "time_window" || type === "nearby";
  const segment = picksAudience && automation.segment !== "removed" ? automation.segment : "all";
  const campaign = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(campaigns)
      .values({
        id: newId("cmp"),
        businessId: business.id,
        kind: "automation",
        templateKey: null,
        name: automation.name.trim().slice(0, 60) || "Promotion",
        status: automation.active ? "active" : "paused",
        messageKind: "marketing",
        trigger: automation.trigger,
        audience: { segment },
        variants: settings.variants,
        offerTemplate: settings.offerTemplate,
        holdoutPercent: settings.holdoutPercent,
        priority: settings.priority,
        cooldownDays: settings.cooldownDays,
        conversionWindowDays: business.settings.conversionWindowDays,
        createdBy: "user",
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await audit(tx, {
      businessId: business.id,
      actor: input.actor,
      action: "campaign.create",
      campaignId: created.id,
      summary: `${automation.active ? "Started" : "Saved"} the promotion "${created.name}"`,
      now,
    });
    return created;
  });
  return { ok: true, campaign };
}

/** Sends a draft or scheduled broadcast right away. Each customer gets it at most once. */
export async function sendBroadcastNow(
  db: Db,
  input: { businessId: string; campaignId: string; actor: Actor; now: Date },
): Promise<{ ok: true; summary: BroadcastSummary } | { ok: false; reason: "not_found" | "already_sent" }> {
  const campaign = await getCampaign(db, input.businessId, input.campaignId);
  if (!campaign || campaign.kind !== "broadcast") return { ok: false, reason: "not_found" };
  if (campaign.status !== "draft" && campaign.status !== "scheduled") return { ok: false, reason: "already_sent" };
  await audit(db, {
    businessId: input.businessId,
    actor: input.actor,
    action: "campaign.send",
    campaignId: campaign.id,
    summary: `Sent the broadcast "${campaign.name}"`,
    now: input.now,
  });
  return { ok: true, summary: await sendBroadcast(db, campaign.id, input.now) };
}

/** Cancels a broadcast that has not gone out yet. */
export async function cancelBroadcast(
  db: Db,
  input: { businessId: string; campaignId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const campaign = await getCampaign(tx, input.businessId, input.campaignId);
    if (!campaign || campaign.kind !== "broadcast") return false;
    if (campaign.status !== "draft" && campaign.status !== "scheduled") return false;
    await tx
      .update(campaigns)
      .set({ status: "archived", scheduledFor: null, updatedAt: input.now })
      .where(eq(campaigns.id, campaign.id));
    await audit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "campaign.cancel",
      campaignId: campaign.id,
      summary: `Cancelled the broadcast "${campaign.name}"`,
      now: input.now,
    });
    return true;
  });
}

/**
 * Ends a promotion the owner built: it stops for good and leaves the list, and its results stay.
 * Starters can only be switched off, so they are always there to switch back on.
 */
export async function endAutomation(
  db: Db,
  input: { businessId: string; campaignId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const campaign = await getCampaign(tx, input.businessId, input.campaignId);
    if (!campaign || campaign.kind !== "automation" || campaign.templateKey !== null) return false;
    if (campaign.status === "archived") return false;
    await tx
      .update(campaigns)
      .set({ status: "archived", pausedReason: null, updatedAt: input.now })
      .where(eq(campaigns.id, campaign.id));
    await audit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "campaign.end",
      campaignId: campaign.id,
      summary: `Ended the promotion "${campaign.name}"`,
      now: input.now,
    });
    return true;
  });
}

// --- Audience (AUTO-08) ----------------------------------------------------------------------------

export type AudienceEstimate = {
  segment: Segment;
  /** Everyone in the segment. */
  total: number;
  /** Turned promotions off, so they are skipped. */
  optedOut: number;
  /** Already at their weekly limit right now, so they would be skipped today. */
  overCap: number;
  blocked: number;
  /** Who would actually be considered if this went out now (before the holdout is taken). */
  reachable: number;
};

/** Pure tally behind the audience estimate, so the rules can be tested without a database. */
export function tallyAudience(
  segment: Segment,
  members: Array<{ id: string; marketingOptIn: boolean; blocked: boolean; removed: boolean }>,
  sentLast7Days: Map<string, number>,
  capPerWeek: number,
): AudienceEstimate {
  let optedOut = 0;
  let overCap = 0;
  let blocked = 0;
  let reachable = 0;
  for (const member of members) {
    if (member.blocked) blocked += 1;
    else if (member.removed || !member.marketingOptIn) optedOut += 1;
    else if ((sentLast7Days.get(member.id) ?? 0) >= capPerWeek) overCap += 1;
    else reachable += 1;
  }
  return { segment, total: members.length, optedOut, overCap, blocked, reachable };
}

async function marketingSentByCard(db: DbOrTx, businessId: string, now: Date): Promise<Map<string, number>> {
  const sent = await db
    .select({ cardId: messages.cardId, count: sql<number>`count(*)::int` })
    .from(messages)
    .where(
      and(
        eq(messages.businessId, businessId),
        eq(messages.kind, "marketing"),
        eq(messages.status, "sent"),
        gte(messages.sentAt, new Date(now.getTime() - 7 * DAY_MS)),
      ),
    )
    .groupBy(messages.cardId);
  return new Map(sent.map((row) => [row.cardId, row.count]));
}

export async function estimateAudience(
  db: DbOrTx,
  business: Business,
  program: Program,
  segment: Segment,
  now: Date,
  sentLast7Days?: Map<string, number>,
): Promise<AudienceEstimate> {
  const members = await cardsInSegment(db, business, program, segment, now);
  const sent = sentLast7Days ?? (await marketingSentByCard(db, business.id, now));
  return tallyAudience(
    segment,
    members.map((card) => ({
      id: card.id,
      marketingOptIn: card.marketingOptIn,
      blocked: card.blockedAt !== null,
      removed: card.removedAt !== null,
    })),
    sent,
    business.settings.marketingCapPerWeek,
  );
}

/** Estimates for every built-in segment, so the composer can switch audience without a round trip. */
export async function estimateAllAudiences(
  db: DbOrTx,
  business: Business,
  program: Program,
  now: Date,
): Promise<Record<Segment, AudienceEstimate>> {
  const sent = await marketingSentByCard(db, business.id, now);
  const result = {} as Record<Segment, AudienceEstimate>;
  for (const segment of SEGMENTS) {
    result[segment] = await estimateAudience(db, business, program, segment, now, sent);
  }
  return result;
}

// --- Message log -------------------------------------------------------------------------------------

export type CampaignMessageRow = {
  id: string;
  cardId: string;
  customer: string | null;
  scanCode: string;
  status: "queued" | "sent" | "holdout" | "skipped";
  skipReason: string | null;
  variantId: string | null;
  body: string;
  createdAt: Date;
  sentAt: Date | null;
  scheduledFor: Date | null;
  convertedAt: Date | null;
};

/**
 * The latest messages of one campaign, one row per customer. Empty for a nearby promotion:
 * a named row with a time would say when that person was near a spot (PRD SEC-12).
 */
export async function campaignMessages(
  db: DbOrTx,
  businessId: string,
  campaignId: string,
  limit = 40,
): Promise<CampaignMessageRow[]> {
  return db
    .select({
      id: messages.id,
      cardId: messages.cardId,
      customer: cards.displayName,
      scanCode: cards.scanCode,
      status: messages.status,
      skipReason: messages.skipReason,
      variantId: messages.variantId,
      body: messages.body,
      createdAt: messages.createdAt,
      sentAt: messages.sentAt,
      scheduledFor: messages.scheduledFor,
      convertedAt: messages.convertedAt,
    })
    .from(messages)
    .innerJoin(cards, eq(cards.id, messages.cardId))
    .innerJoin(campaigns, eq(campaigns.id, messages.campaignId))
    .where(and(eq(messages.businessId, businessId), eq(messages.campaignId, campaignId), notNearbyCampaign))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit);
}

/** Campaign names by id, for labelling messages on a customer's profile. */
export async function campaignNames(db: DbOrTx, businessId: string): Promise<Map<string, string>> {
  const list = await db
    .select({ id: campaigns.id, name: campaigns.name })
    .from(campaigns)
    .where(eq(campaigns.businessId, businessId));
  return new Map(list.map((campaign) => [campaign.id, campaign.name]));
}

/** Why a message was not sent, in words an owner would use. */
export function skipReasonLabel(reason: string | null): string {
  switch (reason) {
    case "opted_out":
      return "They turned off promotions";
    case "card_removed":
      return "They removed the card";
    case "blocked":
      return "Their card is blocked";
    case "frequency_cap":
      return "Weekly message limit reached";
    case "budget":
      return "Weekly offer budget used up";
    case "cooldown":
      return "Got this campaign too recently";
    case "quiet_hours":
      return "Walked by during quiet hours";
    case "campaign_paused":
      return "The campaign was paused before it went out";
    default:
      return "Not sent";
  }
}
