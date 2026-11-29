import "server-only";
import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import type { Actor } from "@/lib/auth/dal";
import type { Db, DbOrTx } from "@/lib/db/client";
import type { BusinessHours, BusinessSettings, CardDesign, Category } from "@/lib/db/json-types";
import { auditLog, businesses, cards, memberships, programs, staffMembers } from "@/lib/db/schema";
import type { Business, Program, StaffMember } from "@/lib/db/schema";
import {
  CATEGORY_INFO,
  DEFAULT_HOURS,
  DEFAULT_SETTINGS,
  PLATFORM_MAX_MARKETING_PER_WEEK,
  defaultDesign,
  defaultTerms,
  rewardLineAfterProgramChange,
} from "@/lib/domain/defaults";
import { passProfileChanged, passSettingsChanged } from "@/lib/domain/pass-profile";
import { getSecret } from "@/lib/env";
import { slugify } from "@/lib/format";
import { hmac, newId } from "@/lib/ids";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { ensureCampaignTemplates } from "./automations";
import { queueCardDelivery, queueGoogleClassSync } from "./delivery";
import { createTapKey } from "./taps";

async function uniqueSlug(tx: DbOrTx, name: string): Promise<string> {
  const base = slugify(name) || "business";
  let slug = base;
  for (let attempt = 2; attempt < 200; attempt++) {
    const [taken] = await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug)).limit(1);
    if (!taken) return slug;
    slug = `${base}-${attempt}`;
  }
  return `${base}-${newId("x").slice(2, 8)}`;
}

export type CreateBusinessInput = {
  ownerUserId: string;
  name: string;
  category: Category;
  address: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  now: Date;
};

/** Creates a business with a ready-to-use program, card design, automations and one tap key. */
export async function createBusiness(db: Db, input: CreateBusinessInput): Promise<Business> {
  const info = CATEGORY_INFO[input.category];
  return db.transaction(async (tx) => {
    const [business] = await tx
      .insert(businesses)
      .values({
        id: newId("biz"),
        slug: await uniqueSlug(tx, input.name),
        name: input.name.trim(),
        category: input.category,
        address: input.address.trim(),
        city: input.city.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        hours: DEFAULT_HOURS,
        status: "draft",
        avgOrderValueCents: info.program.avgOrderValueCents,
        design: defaultDesign(input.name, input.category),
        settings: DEFAULT_SETTINGS,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .returning();
    await tx.insert(programs).values({
      id: newId("prg"),
      businessId: business.id,
      name: info.program.name,
      stampsRequired: info.program.stampsRequired,
      rewardTitle: info.program.rewardTitle,
      rewardValueCents: info.program.rewardValueCents,
      rewardCostCents: info.program.rewardCostCents,
      terms: defaultTerms(info.program.stampsRequired, info.program.rewardTitle, 90),
      createdAt: input.now,
      updatedAt: input.now,
    });
    await tx.insert(memberships).values({ userId: input.ownerUserId, businessId: business.id, role: "owner" });
    await ensureCampaignTemplates(tx, business, "none");
    await createTapKey(tx, { businessId: business.id, name: "Front counter", mode: "static", now: input.now });
    return business;
  });
}

async function audit(
  tx: DbOrTx,
  businessId: string,
  actor: Actor,
  action: string,
  summary: string,
  now: Date,
): Promise<void> {
  await tx.insert(auditLog).values({
    id: newId("aud"),
    businessId,
    actorType: actor.type,
    actorId: actor.id,
    actorName: actor.name,
    action,
    targetType: "business",
    targetId: businessId,
    summary,
    createdAt: now,
  });
}

export type ProfileInput = {
  name: string;
  category: Category;
  tagline: string;
  description: string;
  address: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  website: string | null;
  hours: BusinessHours;
  avgOrderValueCents: number;
};

export async function updateBusinessProfile(
  db: Db,
  business: Business,
  input: ProfileInput,
  actor: Actor,
  now: Date,
  baseUrl: string,
): Promise<void> {
  const saved = { ...input, name: input.name.trim() };
  await db.transaction(async (tx) => {
    await tx
      .update(businesses)
      .set({ ...saved, updatedAt: now })
      .where(eq(businesses.id, business.id));
    await audit(tx, business.id, actor, "business.profile", "Updated the business profile", now);
  });
  // Only details printed on the pass need a refresh; the tagline or website, say, don't.
  if (passProfileChanged(business, saved)) {
    await refreshAllPasses(db, business.id, now, baseUrl);
  }
}

/**
 * Publishes a new card design. Every existing card picks it up quietly: the pass
 * changes but no message field does, so nobody gets a notification (DES-05).
 */
export async function publishDesign(
  db: Db,
  business: Business,
  design: CardDesign,
  actor: Actor,
  now: Date,
  baseUrl: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(businesses)
      .set({ design, designVersion: business.designVersion + 1, updatedAt: now })
      .where(eq(businesses.id, business.id));
    await audit(tx, business.id, actor, "design.publish", `Published card design v${business.designVersion + 1}`, now);
  });
  await refreshAllPasses(db, business.id, now, baseUrl);
}

/**
 * Saves the VIP card's design, or turns the VIP card off with `null`. Cards already
 * showing the VIP design are refreshed quietly. Members who are VIPs but haven't
 * tapped since get the new card at their next tap. Turning it off puts every card back
 * on the normal design straight away.
 */
export async function publishVipDesign(
  db: Db,
  business: Business,
  design: CardDesign | null,
  actor: Actor,
  now: Date,
): Promise<void> {
  const showing = await db
    .select({ id: cards.id, apple: cards.appleInstalledAt, google: cards.googleSavedAt })
    .from(cards)
    .where(and(eq(cards.businessId, business.id), isNotNull(cards.vipCardAt)));
  await db.transaction(async (tx) => {
    await tx
      .update(businesses)
      .set({ vipDesign: design, designVersion: business.designVersion + 1, updatedAt: now })
      .where(eq(businesses.id, business.id));
    await tx
      .update(cards)
      .set(design ? { passUpdatedAt: now } : { vipCardAt: null, passUpdatedAt: now })
      .where(and(eq(cards.businessId, business.id), isNotNull(cards.vipCardAt)));
    await audit(
      tx,
      business.id,
      actor,
      "design.publish",
      design ? `Published the VIP card design` : "Turned off the VIP card",
      now,
    );
  });
  for (const card of showing) if (card.apple || card.google) queueCardDelivery(card.id, null);
}

export type VipCardCounts = {
  /** Members ranked VIP right now. */
  vipMembers: number;
  /** Cards already showing the VIP design. */
  showing: number;
  /** Of those, how many sit in each wallet (what a publish pushes to). */
  appleWallet: number;
  googleWallet: number;
};

export async function vipCardCounts(db: DbOrTx, businessId: string): Promise<VipCardCounts> {
  const [row] = await db
    .select({
      vipMembers: sql<number>`count(*) filter (where ${cards.isVip})::int`,
      showing: sql<number>`count(*) filter (where ${cards.vipCardAt} is not null)::int`,
      appleWallet: sql<number>`count(*) filter (where ${cards.vipCardAt} is not null and ${cards.appleInstalledAt} is not null)::int`,
      googleWallet: sql<number>`count(*) filter (where ${cards.vipCardAt} is not null and ${cards.googleSavedAt} is not null)::int`,
    })
    .from(cards)
    .where(and(eq(cards.businessId, businessId), sql`${cards.removedAt} is null`));
  return {
    vipMembers: row?.vipMembers ?? 0,
    showing: row?.showing ?? 0,
    appleWallet: row?.appleWallet ?? 0,
    googleWallet: row?.googleWallet ?? 0,
  };
}

export type ProgramInput = {
  name: string;
  stampsRequired: number;
  stampsPerVisit: number;
  rewardTitle: string;
  rewardDescription: string;
  rewardValueCents: number;
  rewardCostCents: number;
  welcomeStamps: number;
  cooldownMinutes: number;
  dailyMaxStamps: number;
  rewardExpiryDays: number | null;
  terms: string;
};

/** How many members a rule change touches, shown before saving (PROG-07). */
export async function programChangeImpact(
  db: DbOrTx,
  business: Business,
  current: Program,
  nextStampsRequired: number,
): Promise<{ members: number; wouldCompleteCard: number }> {
  const [row] = await db
    .select({
      members: sql<number>`count(*)::int`,
      wouldComplete: sql<number>`count(*) filter (where ${cards.stamps} >= ${nextStampsRequired})::int`,
    })
    .from(cards)
    .where(and(eq(cards.businessId, business.id), sql`${cards.removedAt} is null`));
  return {
    members: row?.members ?? 0,
    wouldCompleteCard: nextStampsRequired < current.stampsRequired ? (row?.wouldComplete ?? 0) : 0,
  };
}

/**
 * Saves program rules. Nobody loses progress (PROG-07): stamps stay as they are, and
 * if the card got shorter, anyone already past the new length keeps their stamps and
 * earns the reward on their next visit.
 */
export async function updateProgram(
  db: Db,
  business: Business,
  program: Program,
  input: ProgramInput,
  actor: Actor,
  now: Date,
  baseUrl: string,
  options: { updateRewardLine?: boolean } = {},
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(programs)
      .set({ ...input, updatedAt: now })
      .where(eq(programs.id, program.id));
    const rewardLine = rewardLineAfterProgramChange(business.design.rewardLine, program, input);
    // A generated reward line keeps in step with the rules on its own. A custom one is
    // only replaced when the owner chose "Update the reward line" in the review step.
    if (rewardLine.kind === "follows" || (rewardLine.kind === "stale" && options.updateRewardLine)) {
      await tx
        .update(businesses)
        .set({
          design: { ...business.design, rewardLine: rewardLine.suggested },
          designVersion: business.designVersion + 1,
          updatedAt: now,
        })
        .where(eq(businesses.id, business.id));
    }
    await audit(tx, business.id, actor, "program.update", "Changed the loyalty program rules", now);
  });
  await refreshAllPasses(db, business.id, now, baseUrl);
}

export async function updateSettings(
  db: Db,
  business: Business,
  settings: BusinessSettings,
  actor: Actor,
  now: Date,
  baseUrl: string,
): Promise<void> {
  const safe: BusinessSettings = {
    ...settings,
    marketingCapPerWeek: Math.max(0, Math.min(PLATFORM_MAX_MARKETING_PER_WEEK, Math.round(settings.marketingCapPerWeek))),
    quietHoursStart: clampHour(settings.quietHoursStart),
    quietHoursEnd: clampHour(settings.quietHoursEnd),
    holdoutPercent: Math.max(0, Math.min(50, Math.round(settings.holdoutPercent))),
    conversionWindowDays: Math.max(1, Math.min(30, Math.round(settings.conversionWindowDays))),
    removalPausePercent: Math.max(0.5, Math.min(20, settings.removalPausePercent)),
  };
  await db.transaction(async (tx) => {
    await tx.update(businesses).set({ settings: safe, updatedAt: now }).where(eq(businesses.id, business.id));
    await audit(tx, business.id, actor, "settings.update", "Changed messaging guardrails", now);
  });
  if (passSettingsChanged(business.settings, safe)) {
    await refreshAllPasses(db, business.id, now, baseUrl);
  }
}

function clampHour(hour: number): number {
  return Math.max(0, Math.min(23, Math.round(hour)));
}

export async function setBusinessStatus(
  db: Db,
  business: Business,
  status: Business["status"],
  actor: Actor,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(businesses).set({ status, updatedAt: now }).where(eq(businesses.id, business.id));
    await audit(tx, business.id, actor, "business.status", `Set the program to ${status}`, now);
  });
}

/**
 * Bumps every card so Wallet re-downloads it, then pushes to every card in Apple
 * Wallet or Google Wallet. The Google loyalty class (colors, logo, banner, title,
 * reward line, terms) is shared by the business's cards, so it's updated once here;
 * each saved Google card then gets its own fields (like the stamp count out of the
 * program's length). No message changes, so it's silent.
 *
 * `baseUrl` is the public origin the Google class links its images to.
 */
export async function refreshAllPasses(db: Db, businessId: string, now: Date, baseUrl: string): Promise<void> {
  await db.update(cards).set({ passUpdatedAt: now }).where(eq(cards.businessId, businessId));
  if (isGoogleWalletConfigured()) queueGoogleClassSync(businessId, baseUrl);
  const installed = await db
    .select({ id: cards.id })
    .from(cards)
    .where(
      and(
        eq(cards.businessId, businessId),
        or(isNotNull(cards.appleInstalledAt), isNotNull(cards.googleSavedAt)),
        sql`${cards.removedAt} is null`,
      ),
    );
  for (const card of installed) queueCardDelivery(card.id, null);
}

export type WalletCardCounts = {
  appleWallet: number;
  /** Cards whose customer chose "Add to Google Wallet". Google doesn't confirm the save. */
  googleWallet: number;
};

/** How many of a business's active cards a design publish pushes to each wallet. */
export async function walletCardCounts(db: DbOrTx, businessId: string): Promise<WalletCardCounts> {
  const [row] = await db
    .select({
      appleWallet: sql<number>`count(*) filter (where ${cards.appleInstalledAt} is not null)::int`,
      googleWallet: sql<number>`count(*) filter (where ${cards.googleSavedAt} is not null)::int`,
    })
    .from(cards)
    .where(and(eq(cards.businessId, businessId), sql`${cards.removedAt} is null`));
  return { appleWallet: row?.appleWallet ?? 0, googleWallet: row?.googleWallet ?? 0 };
}

// --- Staff (TAP-10) ------------------------------------------------------------------------------

export function pinLookup(businessId: string, pin: string): string {
  return hmac(getSecret(), `staff-pin:${businessId}:${pin}`);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export async function createStaffMember(
  db: Db,
  input: { businessId: string; name: string; pin: string; actor: Actor; now: Date },
): Promise<{ ok: true; staff: StaffMember } | { ok: false; reason: "pin_taken" | "invalid_pin" }> {
  if (!isValidPin(input.pin)) return { ok: false, reason: "invalid_pin" };
  const lookup = pinLookup(input.businessId, input.pin);
  const [taken] = await db
    .select({ id: staffMembers.id })
    .from(staffMembers)
    .where(and(eq(staffMembers.businessId, input.businessId), eq(staffMembers.pinLookup, lookup)))
    .limit(1);
  if (taken) return { ok: false, reason: "pin_taken" };
  const staff = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(staffMembers)
      .values({
        id: newId("stf"),
        businessId: input.businessId,
        name: input.name.trim(),
        pinLookup: lookup,
        createdAt: input.now,
      })
      .returning();
    await audit(tx, input.businessId, input.actor, "staff.create", `Added staff member ${created.name}`, input.now);
    return created;
  });
  return { ok: true, staff };
}

export async function findStaffByPin(db: DbOrTx, businessId: string, pin: string): Promise<StaffMember | null> {
  if (!isValidPin(pin)) return null;
  const [staff] = await db
    .select()
    .from(staffMembers)
    .where(
      and(
        eq(staffMembers.businessId, businessId),
        eq(staffMembers.pinLookup, pinLookup(businessId, pin)),
        eq(staffMembers.active, true),
      ),
    )
    .limit(1);
  return staff ?? null;
}
