// Database schema (PostgreSQL). After changing this file run `npm run db:generate`
// to create a migration under ./drizzle. Keep it free of "@/..." imports because
// drizzle-kit bundles it on its own.
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type {
  BusinessHours,
  BusinessSettings,
  CampaignAudience,
  CampaignTrigger,
  CampaignVariant,
  CardDesign,
  Category,
  EventMeta,
  MessageDelivery,
  OfferKind,
  OfferTemplate,
} from "./json-types";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

// --- Business side -----------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    isAdmin: boolean("is_admin").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_key").on(t.email)],
);

export const businesses = pgTable(
  "businesses",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    category: text("category").$type<Category>().notNull().default("other"),
    tagline: text("tagline").notNull().default(""),
    description: text("description").notNull().default(""),
    address: text("address").notNull().default(""),
    city: text("city").notNull().default(""),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    phone: text("phone"),
    website: text("website"),
    timezone: text("timezone").notNull().default("America/Vancouver"),
    hours: jsonb("hours").$type<BusinessHours>(),
    /** draft = still onboarding; live = issuing cards; paused = owner switched it off. */
    status: text("status").$type<"draft" | "live" | "paused">().notNull().default("draft"),
    /** Set by a platform admin; only verified businesses are listed in the consumer app (ADM-01). */
    verifiedAt: ts("verified_at"),
    avgOrderValueCents: integer("avg_order_value_cents").notNull().default(650),
    design: jsonb("design").$type<CardDesign>().notNull(),
    designVersion: integer("design_version").notNull().default(1),
    settings: jsonb("settings").$type<BusinessSettings>().notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("businesses_slug_key").on(t.slug)],
);

export const memberships = pgTable(
  "memberships",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "manager">().notNull().default("owner"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.businessId] })],
);

export const staffMembers = pgTable(
  "staff_members",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** HMAC of business id + PIN, so a PIN can be looked up without storing it. */
    pinLookup: text("pin_lookup").notNull(),
    active: boolean("active").notNull().default(true),
    lastActiveAt: ts("last_active_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("staff_business_pin_key").on(t.businessId, t.pinLookup)],
);

export const programs = pgTable(
  "programs",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    stampsRequired: integer("stamps_required").notNull().default(10),
    stampsPerVisit: integer("stamps_per_visit").notNull().default(1),
    rewardTitle: text("reward_title").notNull(),
    rewardDescription: text("reward_description").notNull().default(""),
    /** What the reward is worth to the customer (savings, ROI). */
    rewardValueCents: integer("reward_value_cents").notNull().default(500),
    /** What giving it away costs the business. */
    rewardCostCents: integer("reward_cost_cents").notNull().default(150),
    welcomeStamps: integer("welcome_stamps").notNull().default(1),
    cooldownMinutes: integer("cooldown_minutes").notNull().default(30),
    dailyMaxStamps: integer("daily_max_stamps").notNull().default(4),
    /** null = rewards never expire. */
    rewardExpiryDays: integer("reward_expiry_days").default(90),
    terms: text("terms").notNull().default(""),
    /** Members can invite friends; both sides get bonus stamps (APP-13). */
    referralsEnabled: boolean("referrals_enabled").notNull().default(true),
    /** Extra stamps a referred friend starts with, on top of the welcome stamps. */
    referralFriendStamps: integer("referral_friend_stamps").notNull().default(1),
    /** Stamps the inviter gets once the friend makes a first in-person visit. */
    referralReferrerStamps: integer("referral_referrer_stamps").notNull().default(1),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("programs_business_key").on(t.businessId)],
);

// --- Customer side -----------------------------------------------------------

/** Cross-business identity that owns cards. Anonymous by default (SEC-09). */
export const consumers = pgTable("consumers", {
  id: text("id").primaryKey(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** A browser (cookie) or app install that acts for a consumer. */
export const devices = pgTable(
  "devices",
  {
    id: text("id").primaryKey(),
    consumerId: text("consumer_id")
      .notNull()
      .references(() => consumers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    platform: text("platform").$type<"web" | "ios" | "android">().notNull(),
    pushToken: text("push_token"),
    appVersion: text("app_version"),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("devices_token_hash_key").on(t.tokenHash), index("devices_consumer_idx").on(t.consumerId)],
);

/** One customer's loyalty card at one business. This is what a business calls a "customer". */
export const cards = pgTable(
  "cards",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    programId: text("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "cascade" }),
    consumerId: text("consumer_id")
      .notNull()
      .references(() => consumers.id, { onDelete: "cascade" }),
    /** Apple Wallet serial number. */
    serial: text("serial").notNull(),
    /** Printed in the card's QR code; only useful to signed-in staff. */
    scanCode: text("scan_code").notNull(),
    /** Secret in the web card link (/c/<token>); whoever holds it holds the card. */
    accessToken: text("access_token").notNull(),
    /**
     * Public code in this card's invite link (/r/<code>). Safe to share, unlike the
     * access token. New cards get a readable code from the app; the database default
     * only fills in cards that existed before referrals.
     */
    referralCode: text("referral_code")
      .notNull()
      .default(sql`upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10))`),
    /** Apple Wallet web-service authentication token. */
    walletAuthToken: text("wallet_auth_token").notNull(),
    stamps: integer("stamps").notNull().default(0),
    lifetimeStamps: integer("lifetime_stamps").notNull().default(0),
    visitCount: integer("visit_count").notNull().default(0),
    /** Running average of days between visits; null until the second visit. */
    avgGapDays: real("avg_gap_days"),
    lastVisitAt: ts("last_visit_at"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
    source: text("source").$type<"tap" | "qr" | "app" | "staff" | "referral">().notNull().default("tap"),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(true),
    displayName: text("display_name"),
    birthdayMonth: integer("birthday_month"),
    birthdayDay: integer("birthday_day"),
    phone: text("phone"),
    email: text("email"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    notes: text("notes"),
    isVip: boolean("is_vip").notNull().default(false),
    blockedAt: ts("blocked_at"),
    /** The customer deleted the pass or left the program. */
    removedAt: ts("removed_at"),
    /** Since when a device has held the Apple Wallet pass; null again once none does. */
    appleInstalledAt: ts("apple_installed_at"),
    googleSavedAt: ts("google_saved_at"),
    /** Text in the card's offer area; changing it is what notifies the lock screen. */
    currentMessage: text("current_message"),
    currentMessageAt: ts("current_message_at"),
    /** Bumped whenever the pass content changes (Wallet's Last-Modified). */
    passUpdatedAt: ts("pass_updated_at").notNull().defaultNow(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cards_serial_key").on(t.serial),
    uniqueIndex("cards_scan_code_key").on(t.scanCode),
    uniqueIndex("cards_access_token_key").on(t.accessToken),
    uniqueIndex("cards_referral_code_key").on(t.referralCode),
    uniqueIndex("cards_business_consumer_key").on(t.businessId, t.consumerId),
    index("cards_consumer_idx").on(t.consumerId),
    index("cards_business_last_visit_idx").on(t.businessId, t.lastVisitAt),
  ],
);

export const rewards = pgTable(
  "rewards",
  {
    id: text("id").primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    valueCents: integer("value_cents").notNull().default(0),
    costCents: integer("cost_cents").notNull().default(0),
    source: text("source").$type<"earned" | "granted" | "campaign">().notNull().default("earned"),
    earnedAt: ts("earned_at").notNull().defaultNow(),
    expiresAt: ts("expires_at"),
    redeemedAt: ts("redeemed_at"),
    voidedAt: ts("voided_at"),
  },
  (t) => [index("rewards_card_idx").on(t.cardId), index("rewards_business_idx").on(t.businessId, t.earnedAt)],
);

export const EVENT_TYPES = [
  "join",
  "stamp",
  "reward_earned",
  "redeem",
  "adjust",
  "reward_granted",
  "reward_voided",
  "offer_applied",
  "card_removed",
  "card_restored",
  "opt_out",
  "opt_in",
  "referral_bonus",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Append-only log of everything that happens to a card (DASH-11). */
export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    cardId: text("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    type: text("type").$type<EventType>().notNull(),
    stampsDelta: integer("stamps_delta").notNull().default(0),
    /** Order amount if staff entered one (TAP-13). */
    amountCents: integer("amount_cents"),
    /** True when this event is a customer visit that counts toward revenue. */
    isVisit: boolean("is_visit").notNull().default(false),
    rewardId: text("reward_id"),
    offerId: text("offer_id"),
    tapKeyId: text("tap_key_id"),
    staffId: text("staff_id"),
    userId: text("user_id"),
    source: text("source").$type<"tap" | "qr" | "staff" | "dashboard" | "app" | "system">().notNull(),
    reason: text("reason"),
    meta: jsonb("meta").$type<EventMeta>(),
    undoneAt: ts("undone_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("events_business_created_idx").on(t.businessId, t.createdAt),
    index("events_card_created_idx").on(t.cardId, t.createdAt),
    index("events_business_type_idx").on(t.businessId, t.type, t.createdAt),
  ],
);

/**
 * One friend invited by one member, at one business (APP-13). The friend's bonus is
 * given when they join; the inviter's when the friend first visits in person, which a
 * self-invite from a private browser tab can't fake without a real visit.
 */
export const referrals = pgTable(
  "referrals",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    referrerCardId: text("referrer_card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    friendCardId: text("friend_card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    /**
     * pending = waiting for the friend's first visit; rewarded = the inviter got their
     * stamps; capped = the inviter had been paid for too many friends lately; expired =
     * no visit in time, or the inviter's card can no longer earn.
     */
    status: text("status").$type<"pending" | "rewarded" | "capped" | "expired">().notNull().default("pending"),
    /** Bonus amounts promised when the friend joined; later program changes don't alter them. */
    friendStamps: integer("friend_stamps").notNull(),
    referrerStamps: integer("referrer_stamps").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    settledAt: ts("settled_at"),
  },
  (t) => [
    uniqueIndex("referrals_friend_card_key").on(t.friendCardId),
    index("referrals_referrer_idx").on(t.referrerCardId, t.settledAt),
    index("referrals_business_idx").on(t.businessId, t.createdAt),
  ],
);

// --- Counter -----------------------------------------------------------------

export const tapKeys = pgTable(
  "tap_keys",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** Appears in the tag's URL: /t/<publicId>. */
    publicId: text("public_id").notNull(),
    name: text("name").notNull(),
    /** static = plain NFC sticker (copyable); secure = NTAG 424 DNA with one-time codes (SEC-01). */
    mode: text("mode").$type<"static" | "secure">().notNull().default("static"),
    /** AES-128 keys (hex) for NTAG 424 DNA Secure Dynamic Messaging. */
    sdmMetaKey: text("sdm_meta_key"),
    sdmFileKey: text("sdm_file_key"),
    /** Highest tap counter accepted from the tag; lower or equal counters are replays. */
    lastCounter: integer("last_counter").notNull().default(0),
    tagUid: text("tag_uid"),
    staffId: text("staff_id"),
    active: boolean("active").notNull().default(true),
    lastUsedAt: ts("last_used_at"),
    tapCount: integer("tap_count").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tap_keys_public_id_key").on(t.publicId), index("tap_keys_business_idx").on(t.businessId)],
);

/** Single-use codes shown as a rotating QR on the counter display. */
export const tapCodes = pgTable(
  "tap_codes",
  {
    code: text("code").primaryKey(),
    tapKeyId: text("tap_key_id")
      .notNull()
      .references(() => tapKeys.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
  },
  (t) => [index("tap_codes_key_idx").on(t.tapKeyId, t.createdAt)],
);

/** A verified tap waiting for the customer to join, or to choose stamp vs. redeem. */
export const tapSessions = pgTable("tap_sessions", {
  id: text("id").primaryKey(),
  tapKeyId: text("tap_key_id")
    .notNull()
    .references(() => tapKeys.id, { onDelete: "cascade" }),
  businessId: text("business_id")
    .notNull()
    .references(() => businesses.id, { onDelete: "cascade" }),
  proof: text("proof").$type<"code" | "sun" | "static">().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  completedAt: ts("completed_at"),
});

// --- Offers and messaging ------------------------------------------------------

export const offers = pgTable(
  "offers",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    kind: text("kind").$type<OfferKind>().notNull(),
    value: integer("value").notNull().default(0),
    /** everyone = any member during the window; targeted = only cards it was attached to. */
    scope: text("scope").$type<"everyone" | "targeted">().notNull().default("everyone"),
    startsAt: ts("starts_at").notNull().defaultNow(),
    endsAt: ts("ends_at"),
    limitPerCard: integer("limit_per_card").notNull().default(1),
    active: boolean("active").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("offers_business_idx").on(t.businessId)],
);

/** An offer attached to (or used by) one card. */
export const cardOffers = pgTable(
  "card_offers",
  {
    id: text("id").primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    offerId: text("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    businessId: text("business_id").notNull(),
    assignedAt: ts("assigned_at").notNull().defaultNow(),
    expiresAt: ts("expires_at"),
    redeemedAt: ts("redeemed_at"),
  },
  (t) => [index("card_offers_card_idx").on(t.cardId), index("card_offers_offer_idx").on(t.offerId)],
);

export const campaigns = pgTable(
  "campaigns",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"automation" | "broadcast">().notNull(),
    templateKey: text("template_key"),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    status: text("status")
      .$type<"draft" | "active" | "paused" | "scheduled" | "sent" | "archived">()
      .notNull()
      .default("draft"),
    /** Transactional messages skip the marketing cap and marketing consent (AUTO-22). */
    messageKind: text("message_kind").$type<"transactional" | "marketing">().notNull().default("marketing"),
    trigger: jsonb("trigger").$type<CampaignTrigger>().notNull(),
    audience: jsonb("audience").$type<CampaignAudience>().notNull(),
    variants: jsonb("variants").$type<CampaignVariant[]>().notNull(),
    offerTemplate: jsonb("offer_template").$type<OfferTemplate>(),
    holdoutPercent: integer("holdout_percent").notNull().default(0),
    /** Higher wins when a customer qualifies for several automations at once (AUTO-21). */
    priority: integer("priority").notNull().default(50),
    /** Minimum days before the same customer can get this campaign again. */
    cooldownDays: integer("cooldown_days").notNull().default(30),
    conversionWindowDays: integer("conversion_window_days").notNull().default(7),
    scheduledFor: ts("scheduled_for"),
    sentAt: ts("sent_at"),
    lastRunAt: ts("last_run_at"),
    pausedReason: text("paused_reason"),
    /** Cap on reward cost per week for offers this campaign hands out (AUTO-25). */
    weeklyBudgetCents: integer("weekly_budget_cents"),
    createdBy: text("created_by").$type<"user" | "template" | "ai">().notNull().default("user"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("campaigns_business_idx").on(t.businessId)],
);

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    cardId: text("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id"),
    variantId: text("variant_id"),
    kind: text("kind").$type<"transactional" | "marketing">().notNull(),
    body: text("body").notNull(),
    /** holdout = deliberately not sent, kept to measure lift. */
    status: text("status").$type<"queued" | "sent" | "holdout" | "skipped">().notNull(),
    skipReason: text("skip_reason"),
    scheduledFor: ts("scheduled_for"),
    sentAt: ts("sent_at"),
    offerId: text("offer_id"),
    /** Prevents sending the same trigger occurrence twice. */
    dedupeKey: text("dedupe_key"),
    convertedAt: ts("converted_at"),
    conversionAmountCents: integer("conversion_amount_cents"),
    delivery: jsonb("delivery").$type<MessageDelivery>(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("messages_business_created_idx").on(t.businessId, t.createdAt),
    index("messages_card_created_idx").on(t.cardId, t.createdAt),
    index("messages_campaign_idx").on(t.campaignId),
    uniqueIndex("messages_dedupe_key").on(t.dedupeKey),
  ],
);

/** Apple Wallet devices registered for pass updates. */
export const walletRegistrations = pgTable(
  "wallet_registrations",
  {
    id: text("id").primaryKey(),
    deviceLibraryId: text("device_library_id").notNull(),
    passTypeId: text("pass_type_id").notNull(),
    serial: text("serial").notNull(),
    pushToken: text("push_token").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("wallet_reg_key").on(t.deviceLibraryId, t.passTypeId, t.serial),
    index("wallet_reg_serial_idx").on(t.serial),
  ],
);

// --- Platform ------------------------------------------------------------------

export const auditLog = pgTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id"),
    actorType: text("actor_type").$type<"user" | "staff" | "system" | "ai" | "admin">().notNull(),
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull().default(""),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    summary: text("summary").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_business_created_idx").on(t.businessId, t.createdAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: ts("reset_at").notNull(),
});

export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Business = typeof businesses.$inferSelect;
export type Program = typeof programs.$inferSelect;
export type StaffMember = typeof staffMembers.$inferSelect;
export type Card = typeof cards.$inferSelect;
export type Reward = typeof rewards.$inferSelect;
export type LoyaltyEvent = typeof events.$inferSelect;
export type Referral = typeof referrals.$inferSelect;
export type TapKey = typeof tapKeys.$inferSelect;
export type Offer = typeof offers.$inferSelect;
export type CardOffer = typeof cardOffers.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Device = typeof devices.$inferSelect;
export type AuditEntry = typeof auditLog.$inferSelect;
