import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { hashPassword } from "@/lib/auth/password";
import { CAMPAIGN_TEMPLATES, findTemplate } from "@/lib/domain/campaign-templates";
import { DEFAULT_SETTINGS, defaultTerms } from "@/lib/domain/defaults";
import { rewardReadyMessage, stampMessage } from "@/lib/domain/message-text";
import { nextAverageGap } from "@/lib/domain/stamps";
import { envFlag } from "@/lib/env";
import { newId, newScanCode, newSerial, randomToken } from "@/lib/ids";
import { ensureCampaignTemplates, refreshVipFlags } from "@/lib/services/automations";
import { pinLookup } from "@/lib/services/businesses";
import { newTapKeyPublicId } from "@/lib/services/taps";
import { DAY_MS, HOUR_MS, MINUTE_MS, zonedParts, zonedTimeToUtc } from "@/lib/time";
import type { Db } from "./client";
import type { CampaignVariant, Category, EventMeta } from "./json-types";
import {
  appMeta,
  auditLog,
  businesses,
  campaigns,
  cardOffers,
  cards,
  consumers,
  events,
  memberships,
  messages,
  offers,
  programs,
  rewards,
  staffMembers,
  tapKeys,
  users,
} from "./schema";
import type { Business, Program } from "./schema";
import {
  DEMO_ADMIN,
  DEMO_CITY,
  DEMO_OWNER,
  DEMO_STAFF,
  FIRST_NAMES,
  LAST_INITIALS,
  SEED_BUSINESSES,
} from "./seed-data";
import type { SeedBusiness } from "./seed-data";

const TIME_ZONE = "America/Vancouver";

// --- Deterministic randomness, so the demo looks the same on every machine -------------------

type Rng = {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(list: readonly T[]): T;
  weighted<T>(entries: ReadonlyArray<readonly [T, number]>): T;
};

function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng: Rng = {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    chance: (probability) => next() < probability,
    pick: (list) => list[Math.floor(next() * list.length)],
    weighted: (entries) => {
      const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
      let point = next() * total;
      for (const [value, weight] of entries) {
        point -= weight;
        if (point < 0) return value;
      }
      return entries[entries.length - 1][0];
    },
  };
  return rng;
}

// --- Visit patterns ---------------------------------------------------------------------------------

type HourWeights = ReadonlyArray<readonly [number, number]>;

const HOURS_BY_CATEGORY: Record<Category, HourWeights> = {
  coffee: [[7, 5], [8, 14], [9, 13], [10, 9], [11, 7], [12, 11], [13, 10], [14, 4], [15, 5], [16, 6], [17, 3]],
  bubble_tea: [[11, 3], [12, 8], [13, 9], [14, 8], [15, 12], [16, 13], [17, 11], [18, 9], [19, 7], [20, 5]],
  bakery: [[7, 12], [8, 15], [9, 13], [10, 10], [11, 8], [12, 9], [13, 6], [14, 3]],
  restaurant: [[11, 8], [12, 18], [13, 14], [14, 5], [17, 7], [18, 12], [19, 9]],
  dessert: [[12, 4], [13, 6], [14, 8], [15, 10], [16, 9], [17, 8], [18, 9], [19, 11], [20, 10]],
  barber: [[10, 8], [11, 9], [12, 8], [13, 9], [14, 10], [15, 10], [16, 9], [17, 8], [18, 6]],
  salon: [[10, 8], [11, 9], [12, 8], [13, 9], [14, 10], [15, 10], [16, 9]],
  fitness: [[6, 10], [7, 14], [8, 8], [12, 9], [16, 8], [17, 13], [18, 14], [19, 8]],
  retail: [[10, 6], [11, 8], [12, 10], [13, 10], [14, 9], [15, 10], [16, 9], [17, 7]],
  other: [[10, 8], [11, 9], [12, 10], [13, 10], [14, 9], [15, 9], [16, 8]],
};

/** How much longer the gaps between visits are, relative to a coffee shop. */
const GAP_SCALE: Record<Category, number> = {
  coffee: 1,
  bubble_tea: 1.4,
  bakery: 1.3,
  restaurant: 1.6,
  dessert: 2.2,
  barber: 6,
  salon: 7,
  fitness: 1.1,
  retail: 5,
  other: 2,
};

type Archetype = { name: "daily" | "weekly" | "occasional" | "once"; gap: readonly [number, number]; churn: number };

const ARCHETYPES: ReadonlyArray<readonly [Archetype, number]> = [
  [{ name: "daily", gap: [1.4, 3.2], churn: 0.012 }, 0.2],
  [{ name: "weekly", gap: [4.5, 8], churn: 0.045 }, 0.36],
  [{ name: "occasional", gap: [9, 17], churn: 0.09 }, 0.24],
  [{ name: "once", gap: [0, 0], churn: 1 }, 0.2],
];

function snapToLocalTime(rng: Rng, instantMs: number, hours: HourWeights): number {
  let local = zonedParts(new Date(instantMs), TIME_ZONE);
  // Campus is quiet on weekends: most weekend visits slide into the first half of the week.
  if ((local.weekday === 0 || local.weekday === 6) && rng.chance(0.6)) {
    const daysToMonday = local.weekday === 6 ? 2 : 1;
    local = zonedParts(new Date(instantMs + (daysToMonday + rng.int(0, 3)) * DAY_MS), TIME_ZONE);
  }
  const hour = rng.weighted(hours);
  return (
    zonedTimeToUtc(TIME_ZONE, local.year, local.month, local.day, hour, rng.int(0, 59)).getTime() +
    rng.int(0, 59) * 1000
  );
}

// --- Drafts built in memory, then inserted in bulk ------------------------------------------------------

type VisitDraft = { at: number; bonus: number; offerId: string | null; offerTitle: string | null };

type MessageDraft = {
  campaignId: string;
  variantId: string;
  body: string;
  at: number;
  status: "sent" | "holdout";
  offerId: string | null;
  convertedAt: number | null;
  dedupeKey: string;
};

type CampaignSim = {
  id: string;
  variants: CampaignVariant[];
  holdoutPercent: number;
  startMs: number;
  offerId: string | null;
  offerTitle: string | null;
};

type BroadcastSim = { id: string; body: string; at: number; holdoutPercent: number; lift: number };

type SeedContext = {
  business: Business;
  program: Program;
  seed: SeedBusiness;
  tapKeyId: string;
  staffIds: string[];
  winBack: CampaignSim | null;
  broadcasts: BroadcastSim[];
};

type Rows = {
  consumers: Array<typeof consumers.$inferInsert>;
  cards: Array<typeof cards.$inferInsert>;
  rewards: Array<typeof rewards.$inferInsert>;
  events: Array<typeof events.$inferInsert>;
  messages: Array<typeof messages.$inferInsert>;
  cardOffers: Array<typeof cardOffers.$inferInsert>;
};

/**
 * Simulates one member's whole history up to `horizonMs` (the end of the current week),
 * then writes the part of it that has happened by `horizonMs`. Every random draw depends only
 * on the simulated timeline, never on the real clock, so the same demo comes out whenever
 * the seed runs. Only how much of the current week is visible changes.
 */
function simulateMember(rng: Rng, ctx: SeedContext, horizonMs: number, nowMs: number, rows: Rows): void {
  const { business, program, seed } = ctx;
  const hours = HOURS_BY_CATEGORY[seed.category];
  const scale = GAP_SCALE[seed.category];
  const archetype = rng.weighted(ARCHETYPES);
  const cardId = newId("crd");
  const consumerId = newId("con");

  // More people joined recently than long ago.
  const joinDaysAgo = seed.ageDays * (1 - Math.sqrt(rng.next())) * 0.98 + 0.05;
  const source = rng.weighted([
    ["tap", 0.62],
    ["qr", 0.16],
    ["app", 0.22],
  ] as const);
  const joinIsVisit = source === "tap";
  let joinAt = snapToLocalTime(rng, horizonMs - joinDaysAgo * DAY_MS, hours);
  if (joinAt > horizonMs) joinAt = horizonMs - rng.int(5, 600) * MINUTE_MS;

  const marketingOptIn = !rng.chance(0.06);
  const hasName = rng.chance(0.74);
  const displayName = hasName ? `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_INITIALS.split(""))}.` : null;
  const hasBirthday = hasName && rng.chance(0.4);

  // Phase 1: when do they visit, and which messages did they get along the way?
  const visits: VisitDraft[] = [];
  const drafts: MessageDraft[] = [];
  let firstVisit = joinAt;
  let visitsAtAll = true;
  if (!joinIsVisit) {
    visitsAtAll = rng.chance(0.78);
    firstVisit = snapToLocalTime(rng, joinAt + rng.range(0.2, 6) * DAY_MS, hours);
    if (firstVisit <= joinAt) firstVisit += DAY_MS;
  }

  if (visitsAtAll) {
    let t = firstVisit;
    let churned = false;
    let lastWinBack = Number.NEGATIVE_INFINITY;
    let pendingBonus = 0;
    let pendingOfferId: string | null = null;
    let pendingOfferTitle: string | null = null;
    const gaps: number[] = [];
    while (t <= horizonMs) {
      visits.push({ at: t, bonus: pendingBonus, offerId: pendingOfferId, offerTitle: pendingOfferTitle });
      pendingBonus = 0;
      pendingOfferId = null;
      pendingOfferTitle = null;

      if (archetype.name === "once") churned = true;
      else if (!churned && visits.length >= 2 && rng.chance(archetype.churn)) churned = true;

      let next = Number.POSITIVE_INFINITY;
      if (!churned) {
        const gapDays = rng.range(archetype.gap[0], archetype.gap[1]) * scale * rng.range(0.6, 1.5);
        next = snapToLocalTime(rng, t + gapDays * DAY_MS, hours);
        if (next <= t) next += DAY_MS;
      }

      const usualGap = gaps.length > 0 ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length : 0;
      const riskAfterDays = Math.max(14, usualGap * 2);
      const winBack = ctx.winBack;
      if (winBack && marketingOptIn && riskAfterDays < 30) {
        const riskAt = snapToLocalTime(rng, t + riskAfterDays * DAY_MS, [[10, 3], [11, 4], [12, 3], [14, 2], [15, 2]]);
        const due = riskAt < next && riskAt <= horizonMs - HOUR_MS && riskAt >= winBack.startMs;
        if (due && riskAt - lastWinBack > 30 * DAY_MS) {
          lastWinBack = riskAt;
          // Assigned from the seeded generator (not the card id) so the demo history is identical on every machine.
          const holdout = rng.chance(winBack.holdoutPercent / 100);
          const variant = rng.pick(winBack.variants);
          const draft: MessageDraft = {
            campaignId: winBack.id,
            variantId: variant.id,
            body: variant.body,
            at: riskAt,
            status: holdout ? "holdout" : "sent",
            offerId: holdout ? null : winBack.offerId,
            convertedAt: null,
            dedupeKey: `${winBack.id}:${cardId}:risk:${t}`,
          };
          let returnAt: number | null = null;
          if (next - riskAt <= 7 * DAY_MS) {
            returnAt = next; // would have come back anyway
          } else {
            const comeBack = holdout ? 0.07 : variant.id === "b" ? 0.31 : 0.2;
            if (rng.chance(comeBack)) {
              returnAt = snapToLocalTime(rng, riskAt + rng.range(0.5, 6.4) * DAY_MS, hours);
              if (returnAt <= riskAt) returnAt = riskAt + 3 * HOUR_MS;
              churned = rng.chance(0.4);
            }
          }
          if (returnAt !== null) {
            next = returnAt;
            if (returnAt <= horizonMs) {
              draft.convertedAt = returnAt;
              if (!holdout) {
                pendingBonus = program.stampsPerVisit;
                pendingOfferId = winBack.offerId;
                pendingOfferTitle = winBack.offerTitle;
              }
            }
          }
          drafts.push(draft);
        }
      }

      if (!Number.isFinite(next) || next > horizonMs) break;
      gaps.push((next - t) / DAY_MS);
      t = next;
    }
  }

  // Broadcasts: everyone who was a member got them; a small share came in because of them.
  if (marketingOptIn) {
    for (const broadcast of ctx.broadcasts) {
      if (joinAt >= broadcast.at) continue;
      const holdout = rng.chance(broadcast.holdoutPercent / 100);
      const windowEnd = broadcast.at + 7 * DAY_MS;
      let converted = visits.find((visit) => visit.at > broadcast.at && visit.at <= windowEnd)?.at ?? null;
      const recentlyActive = visits.some((visit) => visit.at > broadcast.at - 45 * DAY_MS && visit.at < broadcast.at);
      if (converted === null && !holdout && recentlyActive && rng.chance(broadcast.lift)) {
        const extra = snapToLocalTime(rng, broadcast.at + rng.range(0.3, 5.5) * DAY_MS, hours);
        if (extra > broadcast.at && extra <= horizonMs) {
          visits.push({ at: extra, bonus: 0, offerId: null, offerTitle: null });
          converted = extra;
        }
      }
      drafts.push({
        campaignId: broadcast.id,
        variantId: "a",
        body: broadcast.body,
        at: broadcast.at,
        status: holdout ? "holdout" : "sent",
        offerId: null,
        convertedAt: converted,
        dedupeKey: `${broadcast.id}:${cardId}:broadcast`,
      });
    }
    visits.sort((a, b) => a.at - b.at);
  }

  // Phase 2: replay every simulated visit to build the full event log.
  type MemberEvent = Omit<typeof events.$inferInsert, "id" | "businessId" | "cardId"> & { at: number };
  type MemberReward = { id: string; earnedAt: number; expiresAt: number | null; redeemedAt: number | null };
  const memberEvents: MemberEvent[] = [];
  const memberRewards: MemberReward[] = [];
  const welcome = Math.min(program.welcomeStamps, program.stampsRequired - 1);
  let simStamps = welcome;
  let simLastVisitAt: number | null = joinIsVisit ? joinAt : null;
  const pending: MemberReward[] = [];

  memberEvents.push({
    at: joinAt,
    type: "join",
    stampsDelta: welcome,
    isVisit: joinIsVisit,
    tapKeyId: joinIsVisit ? ctx.tapKeyId : null,
    source: source === "tap" ? "tap" : source,
    meta: { baseStamps: welcome },
  });

  const stampVisits = joinIsVisit ? visits.slice(1) : visits;
  for (const visit of stampVisits) {
    const usable = pending.findIndex((reward) => reward.expiresAt === null || reward.expiresAt > visit.at);
    if (usable >= 0 && rng.chance(0.72)) {
      const [reward] = pending.splice(usable, 1);
      reward.redeemedAt = visit.at - 40_000;
      memberEvents.push({
        at: visit.at - 40_000,
        type: "redeem",
        rewardId: reward.id,
        tapKeyId: ctx.tapKeyId,
        source: "tap",
        meta: { rewardTitle: program.rewardTitle, valueCents: program.rewardValueCents },
      });
    }

    const base = program.stampsPerVisit;
    const earned = base + visit.bonus;
    simStamps += earned;
    simLastVisitAt = visit.at;

    const byStaff = ctx.staffIds.length > 0 && rng.chance(0.18);
    const meta: EventMeta = { baseStamps: base, bonusStamps: visit.bonus, quantity: 1, proof: byStaff ? "staff" : "static" };
    if (visit.offerTitle) meta.offerTitle = visit.offerTitle;
    memberEvents.push({
      at: visit.at,
      type: "stamp",
      stampsDelta: earned,
      isVisit: true,
      amountCents: rng.chance(0.3)
        ? Math.round((business.avgOrderValueCents * rng.range(0.6, 1.9)) / 25) * 25
        : null,
      offerId: visit.offerId,
      tapKeyId: byStaff ? null : ctx.tapKeyId,
      staffId: byStaff ? rng.pick(ctx.staffIds) : null,
      source: byStaff ? "staff" : "tap",
      meta,
    });
    if (visit.offerId) {
      memberEvents.push({
        at: visit.at,
        type: "offer_applied",
        offerId: visit.offerId,
        source: "tap",
        meta: { offerTitle: visit.offerTitle ?? undefined, bonusStamps: visit.bonus },
      });
    }

    while (simStamps >= program.stampsRequired) {
      simStamps -= program.stampsRequired;
      const reward: MemberReward = {
        id: newId("rwd"),
        earnedAt: visit.at,
        expiresAt: program.rewardExpiryDays === null ? null : visit.at + program.rewardExpiryDays * DAY_MS,
        redeemedAt: null,
      };
      memberRewards.push(reward);
      pending.push(reward);
      memberEvents.push({
        at: visit.at,
        type: "reward_earned",
        rewardId: reward.id,
        source: "tap",
        meta: { rewardTitle: program.rewardTitle, valueCents: program.rewardValueCents },
      });
    }
  }

  // A few people delete the card. Never right after a campaign message, so the demo's
  // campaign health check has nothing to react to.
  let removedAt: number | null = null;
  if (rng.chance(0.06)) {
    const candidate = (simLastVisitAt ?? joinAt) + rng.range(1, 12) * DAY_MS;
    const afterMessage = drafts.some((draft) => draft.at <= candidate && candidate - draft.at < 3 * DAY_MS);
    if (candidate < horizonMs && !afterMessage) {
      removedAt = candidate;
      memberEvents.push({ at: candidate, type: "card_removed", source: "system" });
    }
  }
  const birthdayMonth = hasBirthday ? rng.int(1, 12) : null;
  const birthdayDay = hasBirthday ? rng.int(1, 28) : null;

  // Phase 3: write what has happened by now. No random draws below this line.
  if (joinAt > nowMs) return;
  if (removedAt !== null && removedAt > nowMs) removedAt = null;

  let stamps = 0;
  let lifetimeStamps = 0;
  let visitCount = 0;
  let lastVisitAt: number | null = null;
  let avgGapDays: number | null = null;
  for (const event of memberEvents) {
    if (event.at > nowMs) continue;
    if (event.type === "join" || event.type === "stamp") {
      stamps += event.stampsDelta ?? 0;
      lifetimeStamps += event.stampsDelta ?? 0;
    }
    if (event.type === "reward_earned") stamps -= program.stampsRequired;
    if (event.isVisit) {
      if (lastVisitAt !== null) {
        avgGapDays = nextAverageGap(avgGapDays, visitCount, Math.max(0, (event.at - lastVisitAt) / DAY_MS));
      }
      visitCount += 1;
      lastVisitAt = event.at;
    }
    const { at, ...row } = event;
    rows.events.push({ id: newId("evt"), businessId: business.id, cardId, ...row, createdAt: new Date(at) });
  }

  let hasUsableReward = false;
  for (const reward of memberRewards) {
    if (reward.earnedAt > nowMs) continue;
    const redeemedAt = reward.redeemedAt !== null && reward.redeemedAt <= nowMs ? reward.redeemedAt : null;
    if (redeemedAt === null && (reward.expiresAt === null || reward.expiresAt > nowMs)) hasUsableReward = true;
    rows.rewards.push({
      id: reward.id,
      cardId,
      businessId: business.id,
      title: program.rewardTitle,
      valueCents: program.rewardValueCents,
      costCents: program.rewardCostCents,
      source: "earned",
      earnedAt: new Date(reward.earnedAt),
      expiresAt: reward.expiresAt === null ? null : new Date(reward.expiresAt),
      redeemedAt: redeemedAt === null ? null : new Date(redeemedAt),
    });
  }

  const currentMessage = hasUsableReward
    ? rewardReadyMessage(program.rewardTitle)
    : stampMessage(stamps, program.stampsRequired, program.rewardTitle);
  const lastChange = new Date(lastVisitAt ?? joinAt);

  rows.consumers.push({ id: consumerId, createdAt: new Date(joinAt) });
  rows.cards.push({
    id: cardId,
    businessId: business.id,
    programId: program.id,
    consumerId,
    serial: newSerial(),
    scanCode: newScanCode(),
    accessToken: randomToken(24),
    walletAuthToken: randomToken(24),
    stamps,
    lifetimeStamps,
    visitCount,
    avgGapDays,
    lastVisitAt: lastVisitAt === null ? null : new Date(lastVisitAt),
    joinedAt: new Date(joinAt),
    source,
    marketingOptIn,
    displayName,
    birthdayMonth,
    birthdayDay,
    removedAt: removedAt === null ? null : new Date(removedAt),
    currentMessage,
    currentMessageAt: lastChange,
    passUpdatedAt: lastChange,
    createdAt: new Date(joinAt),
    updatedAt: lastChange,
  });

  for (const draft of drafts) {
    if (draft.at > nowMs) continue;
    const sentAt = new Date(draft.at);
    const convertedAt = draft.convertedAt !== null && draft.convertedAt <= nowMs ? draft.convertedAt : null;
    rows.messages.push({
      id: newId("msg"),
      businessId: business.id,
      cardId,
      campaignId: draft.campaignId,
      variantId: draft.variantId,
      kind: "marketing",
      body: draft.body,
      status: draft.status,
      sentAt: draft.status === "sent" ? sentAt : null,
      offerId: draft.offerId,
      dedupeKey: draft.dedupeKey,
      convertedAt: convertedAt === null ? null : new Date(convertedAt),
      conversionAmountCents: convertedAt === null ? null : business.avgOrderValueCents,
      createdAt: sentAt,
    });
    if (draft.offerId && draft.status === "sent") {
      rows.cardOffers.push({
        id: newId("cof"),
        cardId,
        offerId: draft.offerId,
        businessId: business.id,
        assignedAt: sentAt,
        expiresAt: new Date(draft.at + 7 * DAY_MS),
        redeemedAt: convertedAt === null ? null : new Date(convertedAt),
      });
    }
  }
}

async function insertInChunks<T extends object>(
  insert: (chunk: T[]) => Promise<unknown>,
  list: T[],
  size: number,
): Promise<void> {
  for (let i = 0; i < list.length; i += size) await insert(list.slice(i, i + size));
}

// --- Entry points --------------------------------------------------------------------------------------------

const SEED_MARKER = "seeded";

/** Seeds demo data the first time the database is opened (unless LOOP_SEED_DEMO=false). */
export async function ensureSeeded(db: Db): Promise<void> {
  const [marker] = await db.select().from(appMeta).where(eq(appMeta.key, SEED_MARKER)).limit(1);
  if (marker) return;
  if (!envFlag("LOOP_SEED_DEMO", true)) {
    await db.insert(appMeta).values({ key: SEED_MARKER, value: { demo: false } });
    return;
  }
  await seedDemo(db, new Date());
}

/** Deletes everything and seeds the demo again. Used by the admin console's reset button. */
export async function resetDemo(db: Db): Promise<void> {
  await db.execute(sql`
    truncate table
      audit_log, rate_limits, wallet_registrations, messages, card_offers, offers, campaigns,
      tap_sessions, tap_codes, tap_keys, events, rewards, cards, devices, consumers,
      staff_members, memberships, programs, businesses, users, app_meta
    restart identity cascade
  `);
  await seedDemo(db, new Date());
}

export async function seedDemo(db: Db, now: Date): Promise<void> {
  const nowMs = now.getTime();
  // The simulated timeline is pinned to the calendar week, not to the clock: it always
  // runs from long before this week's Monday to the end of this week, and the database
  // gets whatever part of it has happened by now. That keeps weekdays lined up and makes
  // the result repeatable.
  const anchorMs = startOfLocalWeek(nowMs);
  const horizonMs = anchorMs + 7 * DAY_MS;
  // A fixed seed, so every machine gets the same demo history. This one was chosen out of
  // about forty because every sample campaign shows a positive lift over its holdout group
  // at any point in the week (7 to 31 points). With holdout groups this small, most seeds
  // show at least one campaign with no effect or a negative one, which is realistic but
  // makes for a confusing first look. The numbers are simulated either way.
  const rng = createRng(8);

  const ownerId = newId("usr");
  const adminId = newId("usr");
  await db.insert(users).values([
    {
      id: ownerId,
      email: DEMO_OWNER.email,
      name: DEMO_OWNER.name,
      passwordHash: await hashPassword(DEMO_OWNER.password),
      createdAt: new Date(nowMs - 151 * DAY_MS),
    },
    {
      id: adminId,
      email: DEMO_ADMIN.email,
      name: DEMO_ADMIN.name,
      passwordHash: await hashPassword(DEMO_ADMIN.password),
      isAdmin: true,
      createdAt: new Date(nowMs - 200 * DAY_MS),
    },
  ]);

  for (const seed of SEED_BUSINESSES) {
    const createdAt = new Date(anchorMs - seed.ageDays * DAY_MS);
    const isMain = seed.key === "library-cafe";
    const [business] = await db
      .insert(businesses)
      .values({
        id: newId("biz"),
        slug: seed.key === "library-cafe" ? "the-library-cafe" : seed.key,
        name: seed.name,
        category: seed.category,
        tagline: seed.tagline,
        description: seed.description,
        address: seed.address,
        city: DEMO_CITY,
        latitude: seed.latitude,
        longitude: seed.longitude,
        phone: seed.phone,
        website: null,
        timezone: TIME_ZONE,
        hours: seed.hours,
        status: "live",
        verifiedAt: new Date(createdAt.getTime() + 2 * HOUR_MS),
        avgOrderValueCents: seed.program.avgOrderValueCents,
        design: {
          ...seed.palette,
          stampIcon: seed.stampIcon,
          logoText: seed.logoText,
          logoDataUrl: null,
          heroDataUrl: null,
          programName: seed.program.name,
          rewardLine: seed.rewardLine,
        },
        settings: DEFAULT_SETTINGS,
        isDemo: true,
        createdAt,
        updatedAt: createdAt,
      })
      .returning();
    const [program] = await db
      .insert(programs)
      .values({
        id: newId("prg"),
        businessId: business.id,
        name: seed.program.name,
        stampsRequired: seed.program.stampsRequired,
        rewardTitle: seed.program.rewardTitle,
        rewardValueCents: seed.program.rewardValueCents,
        rewardCostCents: seed.program.rewardCostCents,
        terms: defaultTerms(seed.program.stampsRequired, seed.program.rewardTitle, 90),
        createdAt,
        updatedAt: createdAt,
      })
      .returning();

    if (isMain || seed.key === "tidewater-tea") {
      await db.insert(memberships).values({ userId: ownerId, businessId: business.id, role: "owner", createdAt });
    }

    const staffIds: string[] = [];
    if (isMain) {
      for (const staff of DEMO_STAFF) {
        const id = newId("stf");
        staffIds.push(id);
        await db.insert(staffMembers).values({
          id,
          businessId: business.id,
          name: staff.name,
          pinLookup: pinLookup(business.id, staff.pin),
          createdAt,
        });
      }
    }

    const tapKeyId = newId("tk");
    await db.insert(tapKeys).values({
      id: tapKeyId,
      businessId: business.id,
      publicId: newTapKeyPublicId(),
      name: "Front counter",
      mode: "static",
      createdAt,
    });
    if (isMain) {
      await db.insert(tapKeys).values({
        id: newId("tk"),
        businessId: business.id,
        publicId: newTapKeyPublicId(),
        name: "Espresso bar (secure tag)",
        mode: "secure",
        sdmMetaKey: "00000000000000000000000000000000",
        sdmFileKey: "00000000000000000000000000000000",
        createdAt,
      });
    }

    await ensureCampaignTemplates(db, business, "recommended");

    if (seed.offer) {
      await db.insert(offers).values({
        id: newId("off"),
        businessId: business.id,
        title: seed.offer.title,
        description: seed.offer.description,
        kind: seed.offer.kind,
        value: seed.offer.value,
        scope: "everyone",
        startsAt: new Date(nowMs - 2 * DAY_MS),
        endsAt: new Date(nowMs + seed.offer.days * DAY_MS),
        limitPerCard: seed.offer.kind === "double_stamps" ? 20 : 1,
        createdAt: new Date(nowMs - 2 * DAY_MS),
      });
    }

    // The main café has a campaign history, so the ROI screens have something to show.
    let winBack: CampaignSim | null = null;
    const broadcasts: BroadcastSim[] = [];
    if (isMain) {
      const template = findTemplate("win_back");
      const [campaign] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, "win_back")))
        .limit(1);
      if (template && campaign && template.offerTemplate) {
        const variants: CampaignVariant[] = [
          { id: "a", body: template.body, weight: 1 },
          { id: "b", body: template.alternateBody, weight: 1 },
        ];
        const startMs = anchorMs - 110 * DAY_MS;
        const holdoutPercent = 20;
        await db
          .update(campaigns)
          .set({ variants, holdoutPercent, createdAt: new Date(startMs), lastRunAt: new Date(nowMs - 10 * MINUTE_MS) })
          .where(eq(campaigns.id, campaign.id));
        const offerId = newId("off");
        await db.insert(offers).values({
          id: offerId,
          businessId: business.id,
          campaignId: campaign.id,
          title: template.offerTemplate.title,
          description: template.offerTemplate.description,
          kind: template.offerTemplate.kind,
          value: template.offerTemplate.value,
          scope: "targeted",
          startsAt: new Date(startMs),
          createdAt: new Date(startMs),
        });
        winBack = {
          id: campaign.id,
          variants,
          holdoutPercent,
          startMs,
          offerId,
          offerTitle: template.offerTemplate.title,
        };
      }
      await db
        .update(campaigns)
        .set({ status: "active" })
        .where(and(eq(campaigns.businessId, business.id), eq(campaigns.templateKey, "one_more")));

      const past = [
        {
          name: "Pumpkin spice is back",
          body: "Pumpkin spice is back at The Library Café. Come try it this week.",
          daysAgo: 34,
          lift: 0.09,
        },
        {
          name: "Double-stamp Tuesday",
          body: "Double stamps all day this Tuesday. Bring a friend.",
          daysAgo: 23,
          lift: 0.14,
        },
        {
          name: "Midterm fuel",
          body: "Midterms? We're open until 6 all week, and your card's waiting.",
          daysAgo: 12,
          lift: 0.12,
        },
        {
          name: "Gingerbread latte is back",
          body: "The gingerbread latte is back until the holidays. Come warm up.",
          daysAgo: 4,
          lift: 0.13,
        },
      ];
      for (const item of past) {
        const id = newId("cmp");
        const at = zonedLocalInstant(anchorMs - item.daysAgo * DAY_MS, 11, 30);
        await db.insert(campaigns).values({
          id,
          businessId: business.id,
          kind: "broadcast",
          name: item.name,
          status: "sent",
          messageKind: "marketing",
          trigger: { type: "manual" },
          audience: { segment: "all" },
          variants: [{ id: "a", body: item.body, weight: 1 }],
          holdoutPercent: DEFAULT_SETTINGS.holdoutPercent,
          cooldownDays: 0,
          sentAt: new Date(at),
          lastRunAt: new Date(at),
          createdBy: "user",
          createdAt: new Date(at - 2 * HOUR_MS),
          updatedAt: new Date(at),
        });
        broadcasts.push({ id, body: item.body, at, holdoutPercent: DEFAULT_SETTINGS.holdoutPercent, lift: item.lift });
      }
      await db.insert(campaigns).values({
        id: newId("cmp"),
        businessId: business.id,
        kind: "broadcast",
        name: "Winter menu launch",
        status: "scheduled",
        messageKind: "marketing",
        trigger: { type: "manual" },
        audience: { segment: "all" },
        variants: [{ id: "a", body: "Our winter menu lands Monday: gingerbread latte and maple oat flat white.", weight: 1 }],
        holdoutPercent: DEFAULT_SETTINGS.holdoutPercent,
        cooldownDays: 0,
        scheduledFor: new Date(zonedLocalInstant(nowMs + 3 * DAY_MS, 10, 0)),
        createdBy: "user",
        createdAt: new Date(nowMs - DAY_MS),
        updatedAt: new Date(nowMs - DAY_MS),
      });
    }

    const rows: Rows = { consumers: [], cards: [], rewards: [], events: [], messages: [], cardOffers: [] };
    const ctx: SeedContext = { business, program, seed, tapKeyId, staffIds, winBack, broadcasts };
    for (let i = 0; i < seed.members; i++) simulateMember(rng, ctx, horizonMs, nowMs, rows);

    await insertInChunks((chunk) => db.insert(consumers).values(chunk), rows.consumers, 500);
    await insertInChunks((chunk) => db.insert(cards).values(chunk), rows.cards, 200);
    await insertInChunks((chunk) => db.insert(rewards).values(chunk), rows.rewards, 400);
    await insertInChunks((chunk) => db.insert(events).values(chunk), rows.events, 400);
    await insertInChunks((chunk) => db.insert(messages).values(chunk), rows.messages, 400);
    await insertInChunks((chunk) => db.insert(cardOffers).values(chunk), rows.cardOffers, 400);

    await seedLastUse(db, business.id);
    if (isMain) await seedManualAdjustments(db, business, rows, ownerId, nowMs);
    await refreshVipFlags(db, business.id, now);
  }

  await db.insert(appMeta).values({
    key: SEED_MARKER,
    value: { demo: true, seededAt: now.toISOString(), templates: CAMPAIGN_TEMPLATES.length },
  });
  await db.insert(appMeta).values({ key: "demo_sim_cursor", value: { at: now.toISOString() } });
}

/** Local midnight on the Monday of the week containing `instantMs`. */
function startOfLocalWeek(instantMs: number): number {
  const local = zonedParts(new Date(instantMs), TIME_ZONE);
  const daysSinceMonday = (local.weekday + 6) % 7;
  const noonThatMonday = zonedTimeToUtc(TIME_ZONE, local.year, local.month, local.day, 12).getTime() - daysSinceMonday * DAY_MS;
  const monday = zonedParts(new Date(noonThatMonday), TIME_ZONE);
  return zonedTimeToUtc(TIME_ZONE, monday.year, monday.month, monday.day).getTime();
}

/** The instant of a given local clock time on the local day containing `instantMs`. */
function zonedLocalInstant(instantMs: number, hour: number, minute: number): number {
  const local = zonedParts(new Date(instantMs), TIME_ZONE);
  return zonedTimeToUtc(TIME_ZONE, local.year, local.month, local.day, hour, minute).getTime();
}

/** Tap counts and staff sign-ins have to agree with the seeded event log. */
async function seedLastUse(db: Db, businessId: string): Promise<void> {
  await db.execute(sql`
    update tap_keys k set tap_count = e.taps, last_used_at = e.last_at
    from (
      select tap_key_id, count(*) filter (where type in ('join', 'stamp'))::int as taps, max(created_at) as last_at
      from events where business_id = ${businessId} and tap_key_id is not null group by tap_key_id
    ) e
    where k.id = e.tap_key_id`);
  await db.execute(sql`
    update staff_members s set last_active_at = e.last_at
    from (
      select staff_id, max(created_at) as last_at
      from events where business_id = ${businessId} and staff_id is not null group by staff_id
    ) e
    where s.id = e.staff_id`);
}

async function seedManualAdjustments(
  db: Db,
  business: Business,
  rows: Rows,
  ownerId: string,
  nowMs: number,
): Promise<void> {
  const samples = [
    { daysAgo: 9, delta: 1, reason: "Tap key was charging, added by hand" },
    { daysAgo: 4, delta: 2, reason: "Bought drinks for two friends" },
    { daysAgo: 1, delta: -1, reason: "Stamped twice by mistake" },
  ];
  const named = rows.cards.filter((card) => card.displayName && !card.removedAt && (card.stamps ?? 0) >= 2);
  for (const [index, sample] of samples.entries()) {
    const card = named[index * 7];
    if (!card) continue;
    const at = new Date(nowMs - sample.daysAgo * DAY_MS);
    await db.insert(events).values({
      id: newId("evt"),
      businessId: business.id,
      cardId: card.id,
      type: "adjust",
      stampsDelta: sample.delta,
      userId: ownerId,
      source: "dashboard",
      reason: sample.reason,
      createdAt: at,
    });
    await db.insert(auditLog).values({
      id: newId("aud"),
      businessId: business.id,
      actorType: "user",
      actorId: ownerId,
      actorName: DEMO_OWNER.name,
      action: "card.adjust",
      targetType: "card",
      targetId: card.id,
      summary: `${sample.delta > 0 ? "Added" : "Removed"} ${Math.abs(sample.delta)} stamp${
        Math.abs(sample.delta) === 1 ? "" : "s"
      }: ${sample.reason}`,
      createdAt: at,
    });
  }
}
