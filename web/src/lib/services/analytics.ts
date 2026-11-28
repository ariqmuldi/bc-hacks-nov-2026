import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { rows } from "@/lib/db/client";
import type { DbOrTx } from "@/lib/db/client";
import type { EventMeta } from "@/lib/db/json-types";
import { campaigns, cards, events } from "@/lib/db/schema";
import type { Business, Campaign, EventType, Program } from "@/lib/db/schema";
import { at } from "@/lib/db/sql";
import { measureLift, pickWinner } from "@/lib/domain/stats";
import type { Confidence, Lift } from "@/lib/domain/stats";
import { DAY_MS, formatDayMonth, startOfZonedDay, startOfZonedMonth, zonedParts, zonedTimeToUtc } from "@/lib/time";
import { estimatedOfferCostCents } from "./automations";

/** Half-open time range: start <= t < end. */
export type Period = { start: Date; end: Date };

export const RANGES = ["today", "7d", "30d", "90d"] as const;
export type RangeKey = (typeof RANGES)[number];
export const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
};
export const RANGE_COMPARISON: Record<RangeKey, string> = {
  today: "vs yesterday",
  "7d": "vs previous 7 days",
  "30d": "vs previous 30 days",
  "90d": "vs previous 90 days",
};

export function rangeDays(range: RangeKey): number {
  return range === "today" ? 1 : range === "7d" ? 7 : range === "30d" ? 30 : 90;
}

/** The selected range, ending now, and the equally long period before it. */
export function periodsFor(range: RangeKey, now: Date, timeZone: string): { current: Period; previous: Period } {
  const days = rangeDays(range);
  const todayStart = startOfZonedDay(now, timeZone);
  const start = range === "today" ? todayStart : new Date(todayStart.getTime() - (days - 1) * DAY_MS);
  const length = now.getTime() - start.getTime();
  const previousStart = new Date(start.getTime() - days * DAY_MS);
  // Compare like with like: a partial "today" is compared with yesterday up to the same time.
  return {
    current: { start, end: now },
    previous: { start: previousStart, end: new Date(previousStart.getTime() + length) },
  };
}

export type Overview = {
  visits: number;
  newMembers: number;
  /** Recorded amounts where staff entered them, otherwise average order value per visit. */
  memberRevenueCents: number;
  /** Share of revenue that is estimated rather than recorded, 0 to 1. */
  estimatedShare: number;
  rewardsRedeemed: number;
  rewardCostCents: number;
  activeVisitors: number;
};

export async function overview(db: DbOrTx, business: Business, period: Period): Promise<Overview> {
  const [row] = await rows<{
    visits: number;
    new_members: number;
    revenue: number;
    estimated: number;
    redeemed: number;
    reward_cost: number;
    visitors: number;
  }>(
    db,
    sql`
      select
        (select count(*) from events e where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
           and e.created_at >= ${at(period.start)} and e.created_at < ${at(period.end)})::int as visits,
        (select count(distinct e.card_id) from events e where e.business_id = ${business.id} and e.is_visit
           and e.undone_at is null and e.created_at >= ${at(period.start)} and e.created_at < ${at(period.end)})::int as visitors,
        (select count(*) from cards c where c.business_id = ${business.id}
           and c.joined_at >= ${at(period.start)} and c.joined_at < ${at(period.end)})::int as new_members,
        (select coalesce(sum(coalesce(e.amount_cents, ${business.avgOrderValueCents}::int)), 0) from events e
           where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
           and e.created_at >= ${at(period.start)} and e.created_at < ${at(period.end)})::int as revenue,
        (select coalesce(sum(${business.avgOrderValueCents}::int), 0) from events e
           where e.business_id = ${business.id} and e.is_visit and e.undone_at is null and e.amount_cents is null
           and e.created_at >= ${at(period.start)} and e.created_at < ${at(period.end)})::int as estimated,
        (select count(*) from rewards r where r.business_id = ${business.id}
           and r.redeemed_at >= ${at(period.start)} and r.redeemed_at < ${at(period.end)})::int as redeemed,
        (select coalesce(sum(r.cost_cents), 0) from rewards r where r.business_id = ${business.id}
           and r.redeemed_at >= ${at(period.start)} and r.redeemed_at < ${at(period.end)})::int as reward_cost
    `,
  );
  const revenue = row?.revenue ?? 0;
  return {
    visits: row?.visits ?? 0,
    newMembers: row?.new_members ?? 0,
    memberRevenueCents: revenue,
    estimatedShare: revenue > 0 ? (row?.estimated ?? 0) / revenue : 0,
    rewardsRedeemed: row?.redeemed ?? 0,
    rewardCostCents: row?.reward_cost ?? 0,
    activeVisitors: row?.visitors ?? 0,
  };
}

export type Membership = {
  issued: number;
  active: number;
  removed: number;
  removalRate: number;
  /** Members with at least one visit in the last 30 days. */
  visited30d: number;
  optedOut: number;
};

export async function membership(db: DbOrTx, business: Business, now: Date): Promise<Membership> {
  const [row] = await rows<{ issued: number; removed: number; visited: number; opted_out: number }>(
    db,
    sql`
      select
        count(*)::int as issued,
        count(*) filter (where c.removed_at is not null)::int as removed,
        count(*) filter (where c.removed_at is null and c.last_visit_at >= ${at(new Date(now.getTime() - 30 * DAY_MS))})::int as visited,
        count(*) filter (where c.removed_at is null and not c.marketing_opt_in)::int as opted_out
      from cards c where c.business_id = ${business.id}
    `,
  );
  const issued = row?.issued ?? 0;
  const removed = row?.removed ?? 0;
  return {
    issued,
    active: issued - removed,
    removed,
    removalRate: issued > 0 ? removed / issued : 0,
    visited30d: row?.visited ?? 0,
    optedOut: row?.opted_out ?? 0,
  };
}

export type DailyPoint = { date: string; label: string; visits: number; joins: number; revenueCents: number };

/** One point per local day for the last `days` days, including days with nothing. */
export async function dailySeries(db: DbOrTx, business: Business, days: number, now: Date): Promise<DailyPoint[]> {
  const tz = business.timezone;
  const start = new Date(startOfZonedDay(now, tz).getTime() - (days - 1) * DAY_MS);
  const visitRows = await rows<{ day: string; visits: number; revenue: number }>(
    db,
    sql`
      select to_char(e.created_at at time zone ${tz}, 'YYYY-MM-DD') as day,
             count(*)::int as visits,
             coalesce(sum(coalesce(e.amount_cents, ${business.avgOrderValueCents}::int)), 0)::int as revenue
      from events e
      where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
        and e.created_at >= ${at(start)} and e.created_at <= ${at(now)}
      group by 1
    `,
  );
  const joinRows = await rows<{ day: string; joins: number }>(
    db,
    sql`
      select to_char(c.joined_at at time zone ${tz}, 'YYYY-MM-DD') as day, count(*)::int as joins
      from cards c
      where c.business_id = ${business.id} and c.joined_at >= ${at(start)} and c.joined_at <= ${at(now)}
      group by 1
    `,
  );
  const visitsByDay = new Map(visitRows.map((row) => [row.day, row]));
  const joinsByDay = new Map(joinRows.map((row) => [row.day, row.joins]));
  const points: DailyPoint[] = [];
  // Step through local calendar days via noon, which is never skipped by a clock change.
  const first = zonedParts(start, tz);
  for (let i = 0; i < days; i++) {
    const noon = new Date(zonedTimeToUtc(tz, first.year, first.month, first.day, 12).getTime() + i * DAY_MS);
    const local = zonedParts(noon, tz);
    const date = `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
    const visit = visitsByDay.get(date);
    points.push({
      date,
      label: formatDayMonth(noon, tz),
      visits: visit?.visits ?? 0,
      joins: joinsByDay.get(date) ?? 0,
      revenueCents: visit?.revenue ?? 0,
    });
  }
  return points;
}

export type HourlyHeatmap = {
  /** First and last local hour shown. */
  startHour: number;
  endHour: number;
  /** values[weekday 0=Monday .. 6=Sunday][hour - startHour] */
  values: number[][];
  busiest: { weekday: number; hour: number; visits: number } | null;
  /** The quietest hour that still falls inside typical opening hours. */
  slowest: { weekday: number; hour: number; visits: number } | null;
};

export async function hourlyHeatmap(db: DbOrTx, business: Business, days: number, now: Date): Promise<HourlyHeatmap> {
  const tz = business.timezone;
  const data = await rows<{ dow: number; hour: number; visits: number }>(
    db,
    sql`
      select extract(dow from e.created_at at time zone ${tz})::int as dow,
             extract(hour from e.created_at at time zone ${tz})::int as hour,
             count(*)::int as visits
      from events e
      where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
        and e.created_at >= ${at(new Date(now.getTime() - days * DAY_MS))}
      group by 1, 2
    `,
  );
  let startHour = 8;
  let endHour = 17;
  if (data.length > 0) {
    startHour = Math.min(...data.map((row) => row.hour));
    endHour = Math.max(...data.map((row) => row.hour));
  }
  const values = Array.from({ length: 7 }, () => Array.from({ length: endHour - startHour + 1 }, () => 0));
  for (const row of data) {
    // Postgres: 0 = Sunday. Shown Monday first.
    const weekday = (row.dow + 6) % 7;
    values[weekday][row.hour - startHour] = row.visits;
  }
  let busiest: HourlyHeatmap["busiest"] = null;
  let slowest: HourlyHeatmap["slowest"] = null;
  const open = business.hours;
  for (let weekday = 0; weekday < 7; weekday++) {
    for (let hour = startHour; hour <= endHour; hour++) {
      const visits = values[weekday][hour - startHour];
      if (!busiest || visits > busiest.visits) busiest = { weekday, hour, visits };
      const day = open?.[(weekday + 1) % 7];
      const opensAt = day?.opens ? Number(day.opens.slice(0, 2)) : null;
      const closesAt = day?.closes ? Number(day.closes.slice(0, 2)) : null;
      // Skip the first and last open hour: those are quiet for reasons a promotion can't fix.
      const isCoreHour = opensAt !== null && closesAt !== null && hour > opensAt && hour < closesAt - 1;
      const isWeekday = weekday < 5;
      if (isCoreHour && isWeekday && (!slowest || visits < slowest.visits)) slowest = { weekday, hour, visits };
    }
  }
  return { startHour, endHour, values, busiest: data.length > 0 ? busiest : null, slowest: data.length > 0 ? slowest : null };
}

export type RewardStats = {
  earned: number;
  redeemed: number;
  redemptionRate: number;
  /** Earned, unused and unexpired. */
  outstanding: number;
  outstandingValueCents: number;
  outstandingCostCents: number;
  expired: number;
  costCents: number;
  expiringSoon: number;
};

export async function rewardStats(db: DbOrTx, business: Business, now: Date): Promise<RewardStats> {
  const [row] = await rows<{
    earned: number;
    redeemed: number;
    outstanding: number;
    outstanding_value: number;
    outstanding_cost: number;
    expired: number;
    cost: number;
    expiring: number;
  }>(
    db,
    sql`
      select
        count(*) filter (where r.voided_at is null)::int as earned,
        count(*) filter (where r.redeemed_at is not null)::int as redeemed,
        count(*) filter (where r.redeemed_at is null and r.voided_at is null and (r.expires_at is null or r.expires_at > ${at(now)}))::int as outstanding,
        coalesce(sum(r.value_cents) filter (where r.redeemed_at is null and r.voided_at is null and (r.expires_at is null or r.expires_at > ${at(now)})), 0)::int as outstanding_value,
        coalesce(sum(r.cost_cents) filter (where r.redeemed_at is null and r.voided_at is null and (r.expires_at is null or r.expires_at > ${at(now)})), 0)::int as outstanding_cost,
        count(*) filter (where r.redeemed_at is null and r.voided_at is null and r.expires_at <= ${at(now)})::int as expired,
        coalesce(sum(r.cost_cents) filter (where r.redeemed_at is not null), 0)::int as cost,
        count(*) filter (where r.redeemed_at is null and r.voided_at is null and r.expires_at > ${at(now)} and r.expires_at <= ${at(new Date(now.getTime() + 14 * DAY_MS))})::int as expiring
      from rewards r where r.business_id = ${business.id}
    `,
  );
  const earned = row?.earned ?? 0;
  const redeemed = row?.redeemed ?? 0;
  return {
    earned,
    redeemed,
    redemptionRate: earned > 0 ? redeemed / earned : 0,
    outstanding: row?.outstanding ?? 0,
    outstandingValueCents: row?.outstanding_value ?? 0,
    outstandingCostCents: row?.outstanding_cost ?? 0,
    expired: row?.expired ?? 0,
    costCents: row?.cost ?? 0,
    expiringSoon: row?.expiring ?? 0,
  };
}

export async function joinSources(db: DbOrTx, business: Business): Promise<Array<{ source: string; count: number }>> {
  return rows<{ source: string; count: number }>(
    db,
    sql`select c.source, count(*)::int as count from cards c where c.business_id = ${business.id} group by 1 order by 2 desc`,
  );
}

export type Engagement = {
  visitsPerMember30d: number;
  /** Share of members who came back at least once after their first visit. */
  repeatRate: number;
  avgDaysBetweenVisits: number | null;
  revenuePerMemberCents: number;
};

export async function engagement(db: DbOrTx, business: Business, now: Date): Promise<Engagement> {
  const [row] = await rows<{ members: number; repeaters: number; avg_gap: number | null; visits30: number; revenue30: number }>(
    db,
    sql`
      select
        count(*) filter (where c.removed_at is null)::int as members,
        count(*) filter (where c.visit_count >= 2)::int as repeaters,
        avg(c.avg_gap_days) filter (where c.avg_gap_days is not null)::float8 as avg_gap,
        (select count(*) from events e where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
           and e.created_at >= ${at(new Date(now.getTime() - 30 * DAY_MS))})::int as visits30,
        (select coalesce(sum(coalesce(e.amount_cents, ${business.avgOrderValueCents}::int)), 0) from events e
           where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
           and e.created_at >= ${at(new Date(now.getTime() - 30 * DAY_MS))})::int as revenue30
      from cards c where c.business_id = ${business.id}
    `,
  );
  const members = row?.members ?? 0;
  const visited = await rows<{ count: number }>(
    db,
    sql`select count(*)::int as count from cards c where c.business_id = ${business.id} and c.visit_count >= 1`,
  );
  const everVisited = visited[0]?.count ?? 0;
  return {
    visitsPerMember30d: members > 0 ? (row?.visits30 ?? 0) / members : 0,
    repeatRate: everVisited > 0 ? (row?.repeaters ?? 0) / everVisited : 0,
    avgDaysBetweenVisits: row?.avg_gap ?? null,
    revenuePerMemberCents: members > 0 ? Math.round((row?.revenue30 ?? 0) / members) : 0,
  };
}

export type MonthSummary = {
  key: string;
  label: string;
  visits: number;
  newMembers: number;
  revenueCents: number;
  rewardsRedeemed: number;
  rewardCostCents: number;
};

/** The last `months` calendar months, newest first (DASH-12). The current month is partial. */
export async function monthlySummary(
  db: DbOrTx,
  business: Business,
  months: number,
  now: Date,
): Promise<MonthSummary[]> {
  const tz = business.timezone;
  const result: MonthSummary[] = [];
  let cursor = startOfZonedMonth(now, tz);
  let end = now;
  for (let i = 0; i < months; i++) {
    const stats = await overview(db, business, { start: cursor, end });
    const local = zonedParts(new Date(cursor.getTime() + 12 * 3_600_000), tz);
    result.push({
      key: `${local.year}-${String(local.month).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("en-CA", { timeZone: tz, month: "long", year: "numeric" }).format(
        new Date(cursor.getTime() + 12 * 3_600_000),
      ),
      visits: stats.visits,
      newMembers: stats.newMembers,
      revenueCents: stats.memberRevenueCents,
      rewardsRedeemed: stats.rewardsRedeemed,
      rewardCostCents: stats.rewardCostCents,
    });
    end = cursor;
    cursor = startOfZonedMonth(new Date(cursor.getTime() - DAY_MS), tz);
  }
  return result;
}

// --- Campaign results (AUTO-27, AUTO-28) --------------------------------------------------------

export type VariantStats = { id: string; body: string; sent: number; converted: number; rate: number };

export type CampaignStats = {
  campaign: Campaign;
  sent: number;
  holdout: number;
  queued: number;
  skipped: number;
  converted: number;
  holdoutConverted: number;
  lift: Lift;
  /** Revenue from recipients' visits inside the conversion window. */
  campaignRevenueCents: number;
  /** Campaign revenue beyond what the holdout group's visit rate predicts. null without a holdout. */
  incrementalRevenueCents: number | null;
  offersRedeemed: number;
  offerCostCents: number;
  /** Recipients who deleted their card within 48 hours of the message. */
  removals: number;
  variants: VariantStats[];
  winner: { winnerId: string; confidence: Confidence } | null;
  lastSentAt: Date | null;
};

type CampaignRow = {
  campaign_id: string;
  variant_id: string | null;
  status: string;
  total: number;
  converted: number;
  revenue: number;
  removals: number;
  last_sent_ms: number | null;
};

export async function campaignStats(
  db: DbOrTx,
  business: Business,
  program: Program,
  options: { since?: Date; campaignId?: string } = {},
): Promise<CampaignStats[]> {
  const sinceFilter = options.since ? sql`and m.created_at >= ${at(options.since)}` : sql``;
  const campaignFilter = options.campaignId ? sql`and m.campaign_id = ${options.campaignId}` : sql``;
  const data = await rows<CampaignRow>(
    db,
    sql`
      select
        m.campaign_id,
        m.variant_id,
        m.status,
        count(*)::int as total,
        count(m.converted_at)::int as converted,
        coalesce(sum(m.conversion_amount_cents), 0)::int as revenue,
        count(*) filter (
          where c.removed_at is not null and m.sent_at is not null
            and c.removed_at >= m.sent_at and c.removed_at < m.sent_at + interval '48 hours'
        )::int as removals,
        (extract(epoch from max(m.sent_at)) * 1000)::float8 as last_sent_ms
      from messages m
      join cards c on c.id = m.card_id
      where m.business_id = ${business.id} and m.campaign_id is not null ${sinceFilter} ${campaignFilter}
      group by 1, 2, 3
    `,
  );
  // Offers are counted over the same window as the messages, so cost lines up with revenue.
  const offerSince = options.since ? sql`and co.redeemed_at >= ${at(options.since)}` : sql``;
  const offerRows = await rows<{ campaign_id: string; redeemed: number }>(
    db,
    sql`
      select o.campaign_id, count(co.redeemed_at)::int as redeemed
      from card_offers co join offers o on o.id = co.offer_id
      where co.business_id = ${business.id} and o.campaign_id is not null ${offerSince}
      group by 1
    `,
  );
  const offersByCampaign = new Map(offerRows.map((row) => [row.campaign_id, row.redeemed]));

  const list = await db
    .select()
    .from(campaigns)
    .where(
      options.campaignId
        ? and(eq(campaigns.businessId, business.id), eq(campaigns.id, options.campaignId))
        : eq(campaigns.businessId, business.id),
    )
    .orderBy(desc(campaigns.priority), desc(campaigns.createdAt));

  return list.map((campaign) => {
    const mine = data.filter((row) => row.campaign_id === campaign.id);
    const sum = (status: string, field: "total" | "converted" | "revenue" | "removals") =>
      mine.filter((row) => row.status === status).reduce((total, row) => total + row[field], 0);
    const sent = sum("sent", "total");
    const holdout = sum("holdout", "total");
    const converted = sum("sent", "converted");
    const holdoutConverted = sum("holdout", "converted");
    const lift = measureLift(sent, converted, holdout, holdoutConverted);
    const campaignRevenueCents = sum("sent", "revenue");
    const perVisit = converted > 0 ? campaignRevenueCents / converted : business.avgOrderValueCents;
    const offersRedeemed = offersByCampaign.get(campaign.id) ?? 0;
    const variants: VariantStats[] = campaign.variants.map((variant) => {
      const variantRows = mine.filter((row) => row.status === "sent" && row.variant_id === variant.id);
      const variantSent = variantRows.reduce((total, row) => total + row.total, 0);
      const variantConverted = variantRows.reduce((total, row) => total + row.converted, 0);
      return {
        id: variant.id,
        body: variant.body,
        sent: variantSent,
        converted: variantConverted,
        rate: variantSent > 0 ? variantConverted / variantSent : 0,
      };
    });
    const lastSent = Math.max(0, ...mine.map((row) => row.last_sent_ms ?? 0));
    return {
      campaign,
      sent,
      holdout,
      queued: sum("queued", "total"),
      skipped: sum("skipped", "total"),
      converted,
      holdoutConverted,
      lift,
      campaignRevenueCents,
      incrementalRevenueCents:
        lift.incrementalVisits === null ? null : Math.round(lift.incrementalVisits * perVisit),
      offersRedeemed,
      offerCostCents: campaign.offerTemplate
        ? offersRedeemed * estimatedOfferCostCents(campaign.offerTemplate, program)
        : 0,
      removals: sum("sent", "removals"),
      variants,
      winner: variants.length > 1 ? pickWinner(variants) : null,
      lastSentAt: lastSent > 0 ? new Date(lastSent) : null,
    };
  });
}

export type RoiSummary = {
  /** "Revenue Loop brought you": incremental revenue across marketing campaigns with a holdout. */
  incrementalRevenueCents: number;
  campaignRevenueCents: number;
  offerCostCents: number;
  messagesSent: number;
  /** Campaigns that sent messages but had no holdout group, so their lift can't be measured. */
  unmeasuredCampaigns: number;
};

/** Headline ROI for a period, built from the same per-campaign numbers the campaign pages show. */
export async function roiSummary(db: DbOrTx, business: Business, program: Program, since: Date): Promise<RoiSummary> {
  const stats = await campaignStats(db, business, program, { since });
  const marketing = stats.filter((entry) => entry.campaign.messageKind === "marketing" && entry.sent > 0);
  return {
    incrementalRevenueCents: Math.max(
      0,
      marketing.reduce((total, entry) => total + (entry.incrementalRevenueCents ?? 0), 0),
    ),
    campaignRevenueCents: marketing.reduce((total, entry) => total + entry.campaignRevenueCents, 0),
    offerCostCents: marketing.reduce((total, entry) => total + entry.offerCostCents, 0),
    messagesSent: marketing.reduce((total, entry) => total + entry.sent, 0),
    unmeasuredCampaigns: marketing.filter((entry) => entry.incrementalRevenueCents === null).length,
  };
}

// --- Activity ----------------------------------------------------------------------------------------

export type ActivityRow = {
  id: string;
  type: EventType;
  cardId: string;
  customer: string | null;
  scanCode: string;
  stampsDelta: number;
  amountCents: number | null;
  source: string;
  reason: string | null;
  meta: EventMeta | null;
  staffId: string | null;
  userId: string | null;
  tapKeyId: string | null;
  undone: boolean;
  createdAt: Date;
};

export async function recentActivity(
  db: DbOrTx,
  business: Business,
  options: { limit?: number; offset?: number; types?: EventType[]; cardId?: string } = {},
): Promise<ActivityRow[]> {
  const conditions = [eq(events.businessId, business.id)];
  if (options.types && options.types.length > 0) {
    conditions.push(inArray(events.type, options.types));
  }
  if (options.cardId) conditions.push(eq(events.cardId, options.cardId));
  const list = await db
    .select({
      id: events.id,
      type: events.type,
      cardId: events.cardId,
      customer: cards.displayName,
      scanCode: cards.scanCode,
      stampsDelta: events.stampsDelta,
      amountCents: events.amountCents,
      source: events.source,
      reason: events.reason,
      meta: events.meta,
      staffId: events.staffId,
      userId: events.userId,
      tapKeyId: events.tapKeyId,
      undoneAt: events.undoneAt,
      createdAt: events.createdAt,
    })
    .from(events)
    .innerJoin(cards, eq(cards.id, events.cardId))
    .where(and(...conditions))
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(options.limit ?? 30)
    .offset(options.offset ?? 0);
  return list.map(({ undoneAt, ...row }) => ({ ...row, undone: undoneAt !== null }));
}

/** Monthly join cohorts and the share of each still visiting N months later (DASH-18). */
export async function cohortRetention(
  db: DbOrTx,
  business: Business,
  now: Date,
): Promise<Array<{ cohort: string; size: number; retained: number[] }>> {
  const tz = business.timezone;
  const data = await rows<{ cohort: string; month_offset: number; members: number }>(
    db,
    sql`
      with joined as (
        select c.id, date_trunc('month', c.joined_at at time zone ${tz}) as cohort
        from cards c where c.business_id = ${business.id}
      ),
      active as (
        select distinct e.card_id, date_trunc('month', e.created_at at time zone ${tz}) as month
        from events e where e.business_id = ${business.id} and e.is_visit and e.undone_at is null
      )
      select to_char(j.cohort, 'YYYY-MM') as cohort,
             ((extract(year from a.month) - extract(year from j.cohort)) * 12
               + extract(month from a.month) - extract(month from j.cohort))::int as month_offset,
             count(distinct j.id)::int as members
      from joined j join active a on a.card_id = j.id and a.month >= j.cohort
      group by 1, 2 order by 1, 2
    `,
  );
  const sizes = await rows<{ cohort: string; size: number }>(
    db,
    sql`
      select to_char(date_trunc('month', c.joined_at at time zone ${tz}), 'YYYY-MM') as cohort, count(*)::int as size
      from cards c where c.business_id = ${business.id} group by 1 order by 1
    `,
  );
  void now;
  return sizes.slice(-6).map(({ cohort, size }) => {
    const mine = data.filter((row) => row.cohort === cohort);
    const longest = Math.max(0, ...mine.map((row) => row.month_offset));
    return {
      cohort,
      size,
      retained: Array.from({ length: longest + 1 }, (_, offset) => {
        const found = mine.find((row) => row.month_offset === offset);
        return size > 0 ? (found?.members ?? 0) / size : 0;
      }),
    };
  });
}
