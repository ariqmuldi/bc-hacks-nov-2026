import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { rows } from "@/lib/db/client";
import type { DbOrTx } from "@/lib/db/client";
import type { Segment } from "@/lib/db/json-types";
import { campaigns, cardOffers, cards, events, messages, offers, rewards } from "@/lib/db/schema";
import type { Business, Card, LoyaltyEvent, Message, Program, Reward } from "@/lib/db/schema";
import { at, fromEpochMs, likePattern } from "@/lib/db/sql";
import {
  AT_RISK_MIN_DAYS,
  CLOSE_TO_REWARD_STAMPS,
  LAPSED_DAYS,
  NEW_DAYS,
  REGULAR_VISITS_30D,
  classify,
} from "@/lib/domain/lifecycle";
import type { Lifecycle } from "@/lib/domain/lifecycle";
import { DAY_MS } from "@/lib/time";

export type CustomerRow = {
  id: string;
  displayName: string | null;
  scanCode: string;
  stamps: number;
  lifetimeStamps: number;
  visitCount: number;
  avgGapDays: number | null;
  lastVisitAt: Date | null;
  joinedAt: Date;
  source: Card["source"];
  marketingOptIn: boolean;
  isVip: boolean;
  tags: string[];
  removed: boolean;
  blocked: boolean;
  visits30d: number;
  visits90d: number;
  /** Recorded amounts where staff entered them, otherwise average order value × visits. */
  spendCents: number;
  rewardsAvailable: number;
  rewardsRedeemed: number;
  inactiveDays: number;
  lifecycle: Lifecycle;
  segments: Segment[];
};

type RawRow = {
  id: string;
  display_name: string | null;
  scan_code: string;
  stamps: number;
  lifetime_stamps: number;
  visit_count: number;
  avg_gap_days: number | null;
  last_visit_ms: number | null;
  joined_ms: number;
  source: Card["source"];
  marketing_opt_in: boolean;
  is_vip: boolean;
  tags: string[] | null;
  removed_ms: number | null;
  blocked: boolean;
  visits_30d: number;
  visits_90d: number;
  spend_cents: number;
  rewards_available: number;
  rewards_redeemed: number;
  inactive_days: number;
};

/** One row per card with the numbers every segment rule needs. Aliased as `b` by callers. */
function baseQuery(business: Business, now: Date): SQL {
  const d30 = at(new Date(now.getTime() - 30 * DAY_MS));
  const d90 = at(new Date(now.getTime() - 90 * DAY_MS));
  return sql`
    select
      c.id,
      c.display_name,
      c.scan_code,
      c.phone,
      c.email,
      c.stamps,
      c.lifetime_stamps,
      c.visit_count,
      c.avg_gap_days::float8 as avg_gap_days,
      (extract(epoch from c.last_visit_at) * 1000)::float8 as last_visit_ms,
      (extract(epoch from c.joined_at) * 1000)::float8 as joined_ms,
      c.joined_at,
      c.source,
      c.marketing_opt_in,
      c.is_vip,
      c.tags,
      (extract(epoch from c.removed_at) * 1000)::float8 as removed_ms,
      (c.blocked_at is not null) as blocked,
      coalesce(v.visits_30d, 0)::int as visits_30d,
      coalesce(v.visits_90d, 0)::int as visits_90d,
      coalesce(v.spend_cents, 0)::int as spend_cents,
      coalesce(r.available, 0)::int as rewards_available,
      coalesce(r.redeemed, 0)::int as rewards_redeemed,
      (extract(epoch from (${at(now)} - coalesce(c.last_visit_at, c.joined_at))) / 86400.0)::float8 as inactive_days
    from cards c
    left join lateral (
      select
        count(*) filter (where e.created_at >= ${d30}) as visits_30d,
        count(*) filter (where e.created_at >= ${d90}) as visits_90d,
        sum(coalesce(e.amount_cents, ${business.avgOrderValueCents}::int)) as spend_cents
      from events e
      where e.card_id = c.id and e.is_visit and e.undone_at is null
    ) v on true
    left join lateral (
      select
        count(*) filter (
          where rw.redeemed_at is null and rw.voided_at is null
            and (rw.expires_at is null or rw.expires_at > ${at(now)})
        ) as available,
        count(*) filter (where rw.redeemed_at is not null) as redeemed
      from rewards rw
      where rw.card_id = c.id
    ) r on true
    where c.business_id = ${business.id}
  `;
}

/** The SQL twin of domain/lifecycle.ts. Every segment except "removed" leaves out removed cards. */
function segmentCondition(segment: Segment, program: Program, now: Date): SQL {
  const active = sql`b.removed_ms is null`;
  switch (segment) {
    case "all":
      return active;
    case "new":
      return sql`${active} and b.joined_at > ${at(new Date(now.getTime() - NEW_DAYS * DAY_MS))}`;
    case "regular":
      return sql`${active} and b.visits_30d >= ${REGULAR_VISITS_30D}`;
    case "vip":
      return sql`${active} and b.is_vip`;
    case "lapsed":
      return sql`${active} and b.inactive_days >= ${LAPSED_DAYS}`;
    case "at_risk":
      return sql`${active} and b.inactive_days < ${LAPSED_DAYS}
        and b.inactive_days >= greatest(${AT_RISK_MIN_DAYS}::float8, coalesce(b.avg_gap_days, 0) * 2)`;
    case "close_to_reward":
      return sql`${active} and (${program.stampsRequired}::int - b.stamps) between 1 and ${CLOSE_TO_REWARD_STAMPS}`;
    case "reward_waiting":
      return sql`${active} and b.rewards_available > 0`;
    case "removed":
      return sql`b.removed_ms is not null`;
  }
}

function toRow(raw: RawRow, program: Program, now: Date): CustomerRow {
  const joinedAt = new Date(raw.joined_ms);
  const lastVisitAt = fromEpochMs(raw.last_visit_ms);
  const removedAt = fromEpochMs(raw.removed_ms);
  const classification = classify(
    {
      joinedAt,
      lastVisitAt,
      visits30d: raw.visits_30d,
      avgGapDays: raw.avg_gap_days,
      stamps: raw.stamps,
      stampsRequired: program.stampsRequired,
      rewardsAvailable: raw.rewards_available,
      isVip: raw.is_vip,
      removedAt,
    },
    now,
  );
  return {
    id: raw.id,
    displayName: raw.display_name,
    scanCode: raw.scan_code,
    stamps: raw.stamps,
    lifetimeStamps: raw.lifetime_stamps,
    visitCount: raw.visit_count,
    avgGapDays: raw.avg_gap_days,
    lastVisitAt,
    joinedAt,
    source: raw.source,
    marketingOptIn: raw.marketing_opt_in,
    isVip: raw.is_vip,
    tags: raw.tags ?? [],
    removed: removedAt !== null,
    blocked: raw.blocked,
    visits30d: raw.visits_30d,
    visits90d: raw.visits_90d,
    spendCents: raw.spend_cents,
    rewardsAvailable: raw.rewards_available,
    rewardsRedeemed: raw.rewards_redeemed,
    inactiveDays: raw.inactive_days,
    lifecycle: classification.primary,
    segments: classification.segments,
  };
}

export const CUSTOMER_SORTS = ["recent", "visits", "spend", "progress", "joined", "name"] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

function orderBy(sort: CustomerSort): SQL {
  switch (sort) {
    case "recent":
      return sql`b.last_visit_ms desc nulls last, b.joined_ms desc`;
    case "visits":
      return sql`b.visit_count desc, b.last_visit_ms desc nulls last`;
    case "spend":
      return sql`b.spend_cents desc, b.visit_count desc`;
    case "progress":
      return sql`b.rewards_available desc, b.stamps desc, b.last_visit_ms desc nulls last`;
    case "joined":
      return sql`b.joined_ms desc`;
    case "name":
      return sql`b.display_name asc nulls last, b.joined_ms desc`;
  }
}

export type ListCustomersInput = {
  business: Business;
  program: Program;
  segment: Segment;
  search?: string;
  sort?: CustomerSort;
  limit?: number;
  offset?: number;
  now: Date;
};

export async function listCustomers(
  db: DbOrTx,
  input: ListCustomersInput,
): Promise<{ rows: CustomerRow[]; total: number }> {
  const { business, program, now } = input;
  const search = input.search?.trim();
  const searchCondition = search
    ? sql`and (
        b.display_name ilike ${likePattern(search)}
        or b.scan_code ilike ${likePattern(search)}
        or b.phone ilike ${likePattern(search)}
        or b.email ilike ${likePattern(search)}
      )`
    : sql``;
  const where = sql`${segmentCondition(input.segment, program, now)} ${searchCondition}`;

  const [countRow] = await rows<{ total: number }>(
    db,
    sql`with b as (${baseQuery(business, now)}) select count(*)::int as total from b where ${where}`,
  );
  const raw = await rows<RawRow>(
    db,
    sql`with b as (${baseQuery(business, now)})
        select * from b where ${where}
        order by ${orderBy(input.sort ?? "recent")}
        limit ${input.limit ?? 50} offset ${input.offset ?? 0}`,
  );
  return { rows: raw.map((row) => toRow(row, program, now)), total: countRow?.total ?? 0 };
}

export type SegmentCounts = Record<Segment, number>;

export async function segmentCounts(
  db: DbOrTx,
  business: Business,
  program: Program,
  now: Date,
): Promise<SegmentCounts> {
  const filter = (segment: Segment) => sql`count(*) filter (where ${segmentCondition(segment, program, now)})::int`;
  const [row] = await rows<Record<string, number>>(
    db,
    sql`with b as (${baseQuery(business, now)})
        select
          ${filter("all")} as "all",
          ${filter("new")} as "new",
          ${filter("regular")} as "regular",
          ${filter("vip")} as "vip",
          ${filter("at_risk")} as "at_risk",
          ${filter("lapsed")} as "lapsed",
          ${filter("close_to_reward")} as "close_to_reward",
          ${filter("reward_waiting")} as "reward_waiting",
          ${filter("removed")} as "removed"
        from b`,
  );
  return {
    all: row?.all ?? 0,
    new: row?.new ?? 0,
    regular: row?.regular ?? 0,
    vip: row?.vip ?? 0,
    at_risk: row?.at_risk ?? 0,
    lapsed: row?.lapsed ?? 0,
    close_to_reward: row?.close_to_reward ?? 0,
    reward_waiting: row?.reward_waiting ?? 0,
    removed: row?.removed ?? 0,
  };
}

/** Full card rows for everyone in a segment (campaign audiences). */
export async function cardsInSegment(
  db: DbOrTx,
  business: Business,
  program: Program,
  segment: Segment,
  now: Date,
): Promise<Card[]> {
  const ids = await rows<{ id: string }>(
    db,
    sql`with b as (${baseQuery(business, now)}) select b.id from b where ${segmentCondition(segment, program, now)}`,
  );
  if (ids.length === 0) return [];
  const result: Card[] = [];
  const idList = ids.map((row) => row.id);
  for (let i = 0; i < idList.length; i += 500) {
    const chunk = idList.slice(i, i + 500);
    result.push(...(await db.select().from(cards).where(inArray(cards.id, chunk))));
  }
  return result;
}

/** Whether one card is in a segment right now, by the same rules as `cardsInSegment`. */
export async function isCardInSegment(
  db: DbOrTx,
  business: Business,
  program: Program,
  segment: Segment,
  cardId: string,
  now: Date,
): Promise<boolean> {
  const found = await rows<{ id: string }>(
    db,
    sql`with b as (${baseQuery(business, now)}) select b.id from b where b.id = ${cardId} and ${segmentCondition(segment, program, now)}`,
  );
  return found.length > 0;
}

/**
 * For a query that (left) joins `campaigns`: keeps rows with no campaign or a campaign that
 * isn't a nearby promotion. Who got a nearby promotion, and when, would tell the owner when
 * that person was near a spot, so the dashboard only ever shows their totals (PRD SEC-12).
 */
export const notNearbyCampaign = sql`(${campaigns.trigger} is null or ${campaigns.trigger}->>'type' <> 'nearby')`;

export type CustomerProfile = {
  card: Card;
  summary: CustomerRow;
  rewards: Reward[];
  events: LoyaltyEvent[];
  messages: Message[];
  activeOffers: Array<{ id: string; title: string; description: string; expiresAt: Date | null }>;
};

export async function getCustomerProfile(
  db: DbOrTx,
  business: Business,
  program: Program,
  cardId: string,
  now: Date,
): Promise<CustomerProfile | null> {
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, cardId), eq(cards.businessId, business.id)))
    .limit(1);
  if (!card) return null;
  const [raw] = await rows<RawRow>(
    db,
    sql`with b as (${baseQuery(business, now)}) select * from b where b.id = ${cardId}`,
  );
  if (!raw) return null;
  const [rewardRows, eventRows, messageRows, offerRows] = [
    await db.select().from(rewards).where(eq(rewards.cardId, cardId)).orderBy(desc(rewards.earnedAt)).limit(50),
    await db.select().from(events).where(eq(events.cardId, cardId)).orderBy(desc(events.createdAt)).limit(100),
    (
      await db
        .select({ message: messages })
        .from(messages)
        .leftJoin(campaigns, eq(campaigns.id, messages.campaignId))
        .where(and(eq(messages.cardId, cardId), notNearbyCampaign))
        .orderBy(desc(messages.createdAt))
        .limit(50)
    ).map((row) => row.message),
    await db
      .select({
        id: cardOffers.id,
        title: offers.title,
        description: offers.description,
        expiresAt: cardOffers.expiresAt,
        redeemedAt: cardOffers.redeemedAt,
      })
      .from(cardOffers)
      .innerJoin(offers, eq(offers.id, cardOffers.offerId))
      .leftJoin(campaigns, eq(campaigns.id, offers.campaignId))
      .where(and(eq(cardOffers.cardId, cardId), notNearbyCampaign))
      .orderBy(desc(cardOffers.assignedAt))
      .limit(20),
  ];
  return {
    card,
    summary: toRow(raw, program, now),
    rewards: rewardRows,
    events: eventRows,
    messages: messageRows,
    activeOffers: offerRows
      .filter((offer) => offer.redeemedAt === null && (offer.expiresAt === null || offer.expiresAt > now))
      .map(({ id, title, description, expiresAt }) => ({ id, title, description, expiresAt })),
  };
}
