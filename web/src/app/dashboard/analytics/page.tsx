import { Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { CSSProperties, ReactNode } from "react";
import { BarList, SegmentedBar } from "@/components/charts/bar-list";
import { ChartFrame } from "@/components/charts/chart-frame";
import { Heatmap } from "@/components/charts/heatmap";
import { TimeSeriesChart } from "@/components/charts/time-series";
import { Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import type { Segment } from "@/lib/db/json-types";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { relativeChange } from "@/lib/domain/stats";
import { formatMoney, formatMoneyCompact, formatNumber, formatPercent, pluralize } from "@/lib/format";
import {
  RANGES,
  RANGE_COMPARISON,
  RANGE_LABELS,
  campaignStats,
  cohortRetention,
  dailySeries,
  engagement,
  hourlyHeatmap,
  joinSources,
  membership,
  monthlySummary,
  overview,
  periodsFor,
  rangeDays,
  rewardStats,
} from "@/lib/services/analytics";
import type { RangeKey } from "@/lib/services/analytics";
import { segmentCounts } from "@/lib/services/customers";
import { DAY_MS } from "@/lib/time";
import { ConfidenceBadge, formatPoints } from "../promotions/_components/campaign-bits";
import { MonthlySummary } from "./_components/monthly-summary";

export const metadata: Metadata = { title: "Analytics" };

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const SOURCE_LABELS: Record<string, string> = {
  tap: "Tap at the counter",
  qr: "Counter QR code",
  app: "Loop app",
  staff: "Added by staff",
  referral: "Referral",
};

const SLIPPING_SEGMENTS: Segment[] = ["at_risk", "lapsed"];

function parseRange(value: string | string[] | undefined): RangeKey {
  return RANGES.find((range) => range === value) ?? "30d";
}

function hourLabel(hour: number): string {
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${hour < 12 ? "AM" : "PM"}`;
}

function cohortLabel(cohort: string): string {
  const [year, month] = cohort.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 15)),
  );
}

export default function AnalyticsPage(props: PageProps<"/dashboard/analytics">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Analytics searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Analytics({ searchParams }: Pick<PageProps<"/dashboard/analytics">, "searchParams">) {
  const { business, program } = await requireBusiness();
  const range = parseRange((await searchParams).range);
  const db = await getDb();
  const now = new Date();
  const { current, previous } = periodsFor(range, now, business.timezone);
  const chartDays = Math.max(14, rangeDays(range));
  const heatDays = Math.max(28, rangeDays(range));
  const campaignDays = Math.max(30, rangeDays(range));

  const stats = await overview(db, business, current);
  const before = await overview(db, business, previous);
  const members = await membership(db, business, now);
  const engaged = await engagement(db, business, now);
  const series = await dailySeries(db, business, chartDays, now);
  const heat = await hourlyHeatmap(db, business, heatDays, now);
  const rewards = await rewardStats(db, business, now);
  const sources = await joinSources(db, business);
  const cohorts = await cohortRetention(db, business, now);
  const months = await monthlySummary(db, business, 6, now);
  const counts = await segmentCounts(db, business, program, now);
  const campaigns = (await campaignStats(db, business, program, { since: new Date(now.getTime() - campaignDays * DAY_MS) }))
    .filter((entry) => entry.sent + entry.holdout > 0)
    .sort((a, b) => (b.incrementalRevenueCents ?? -1) - (a.incrementalRevenueCents ?? -1));

  const rangeLabel = RANGE_LABELS[range].toLowerCase();
  const comparison = RANGE_COMPARISON[range];
  const hours = Array.from({ length: heat.endHour - heat.startHour + 1 }, (_, index) => heat.startHour + index);
  const totalVisits = series.reduce((sum, point) => sum + point.visits, 0);
  const longestCohort = Math.max(0, ...cohorts.map((cohort) => cohort.retained.length));
  const measured = campaigns.filter((entry) => entry.campaign.messageKind === "marketing");
  const incremental = Math.max(
    0,
    measured.reduce((sum, entry) => sum + (entry.incrementalRevenueCents ?? 0), 0),
  );
  // The tile only has room for the gist; "How we calculate this" explains it.
  const estimatedShort =
    stats.estimatedShare >= 0.999
      ? "Estimated"
      : stats.estimatedShare > 0
        ? `${formatPercent(stats.estimatedShare, 0)} estimated`
        : "Entered at the counter";

  return (
    <>
      <PageHeader
        title="Analytics"
        description="How your loyalty program is performing. Every chart has a table view with the exact numbers."
        actions={
          <LinkTabs
            label="Time range"
            active={range}
            items={RANGES.map((key) => ({ key, label: RANGE_LABELS[key], href: `/dashboard/analytics?range=${key}` }))}
          />
        }
      />

      <section aria-labelledby="key-numbers" className="flex flex-col gap-2">
        {/* One caption names the range, so the tiles don't each repeat it. */}
        <p id="key-numbers" className="text-[13px] text-muted">
          Key numbers · {rangeLabel}
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatTile
            label="Member revenue"
            value={formatMoneyCompact(stats.memberRevenueCents)}
            delta={relativeChange(stats.memberRevenueCents, before.memberRevenueCents)}
            deltaLabel={comparison}
            hint={estimatedShort}
          />
          <StatTile
            label="Visits"
            value={formatNumber(stats.visits)}
            delta={relativeChange(stats.visits, before.visits)}
            deltaLabel={comparison}
          />
          <StatTile
            label="Members who visited"
            value={formatNumber(stats.activeVisitors)}
            delta={relativeChange(stats.activeVisitors, before.activeVisitors)}
            deltaLabel={comparison}
          />
          <StatTile
            label="New members"
            value={formatNumber(stats.newMembers)}
            delta={relativeChange(stats.newMembers, before.newMembers)}
            deltaLabel={comparison}
          />
          <StatTile
            label="Rewards redeemed"
            value={formatNumber(stats.rewardsRedeemed)}
            delta={relativeChange(stats.rewardsRedeemed, before.rewardsRedeemed)}
            deltaLabel={comparison}
            hint={`Cost you about ${formatMoney(stats.rewardCostCents)}`}
          />
        </div>
      </section>

      <ChartFrame
        title="Member visits per day"
        subtitle={`Last ${chartDays} days · ${formatNumber(totalVisits)} visits`}
        table={{
          columns: ["Day", "Visits", "New members"],
          rows: series
            .slice()
            .reverse()
            .map((point) => [point.label, point.visits, point.joins]),
        }}
      >
        <TimeSeriesChart
          kind="bars"
          labels={series.map((point) => point.label)}
          series={[{ label: "Visits", color: "series-1", values: series.map((point) => point.visits) }]}
          ariaLabel={`Bar chart of member visits per day over the last ${chartDays} days`}
        />
      </ChartFrame>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Membership" description="Cards you've issued, and how people joined" />
          <CardBody className="flex flex-col gap-5">
            {/* 2×2 like Engagement, so "Promotions off" isn't left alone on a second row. */}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
              <Fact label="Cards issued" value={formatNumber(members.issued)} />
              <Fact label="Active cards" value={formatNumber(members.active)} note={`${formatNumber(members.visited30d)} visited in the last 30 days`} />
              <Fact
                label="Removed"
                value={formatNumber(members.removed)}
                note={`${formatPercent(members.removalRate)} of all cards issued`}
              />
              <Fact
                label="Promotions off"
                value={formatNumber(members.optedOut)}
                note="Still get stamp and reward updates"
              />
            </dl>
            <div>
              <p className="mb-3 text-[13px] font-medium text-ink-2">How members joined</p>
              {sources.length === 0 ? (
                <p className="text-[13px] text-muted">No members yet.</p>
              ) : (
                <BarList
                  items={sources.map((source) => ({
                    label: SOURCE_LABELS[source.source] ?? source.source,
                    value: source.count,
                    display: formatNumber(source.count),
                    note: members.issued > 0 ? `${formatPercent(source.count / members.issued, 0)} of members` : undefined,
                  }))}
                />
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Engagement" description="How often members come back" />
          <CardBody className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
              <Fact
                label="Visits per member"
                value={engaged.visitsPerMember30d.toFixed(1)}
                note="Average over the last 30 days"
              />
              <Fact
                label="Repeat rate"
                value={formatPercent(engaged.repeatRate, 0)}
                note="Came back at least once after their first visit"
              />
              <Fact
                label="Days between visits"
                value={engaged.avgDaysBetweenVisits === null ? "–" : engaged.avgDaysBetweenVisits.toFixed(1)}
                note="Average gap for members with 2 or more visits"
              />
              <Fact
                label="Revenue per member"
                value={formatMoney(engaged.revenuePerMemberCents)}
                note="Member revenue in the last 30 days ÷ active cards"
              />
            </dl>
            <div>
              <p className="mb-3 text-[13px] font-medium text-ink-2">Who&apos;s slipping away</p>
              <BarList
                max={Math.max(1, counts.all)}
                items={SLIPPING_SEGMENTS.map((segment) => ({
                  label: SEGMENT_LABELS[segment],
                  value: counts[segment],
                  display: formatNumber(counts[segment]),
                  note: counts.all > 0 ? `${formatPercent(counts[segment] / counts.all, 0)} of active cards` : undefined,
                }))}
              />
            </div>
            <p className="rounded-xl bg-canvas px-3 py-2.5 text-[13px] text-ink-2">
              A member counts as <strong className="font-semibold">at risk</strong> after twice their own usual gap
              without a visit (at least 14 days), and <strong className="font-semibold">lapsed</strong> after 30 days.{" "}
              <Link href="/dashboard/customers?segment=at_risk" className="font-medium underline underline-offset-2">
                See who&apos;s at risk
              </Link>
            </p>
          </CardBody>
        </Card>
      </div>

      <ChartFrame
        title="Busiest and slowest hours"
        subtitle={`Member visits by day and hour, last ${heatDays} days`}
        table={{
          columns: ["Day", ...hours.map(hourLabel)],
          rows: WEEKDAYS.map((day, index) => [day, ...(heat.values[index] ?? [])]),
        }}
      >
        <div className="flex flex-col gap-4">
          {heat.busiest ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              <li className="rounded-xl bg-canvas px-4 py-3">
                <p className="text-xs text-muted">Busiest hour</p>
                <p className="text-[15px] font-semibold text-ink">
                  {WEEKDAYS[heat.busiest.weekday]} at {hourLabel(heat.busiest.hour)}
                </p>
                <p className="text-[13px] text-muted">{pluralize(heat.busiest.visits, "member visit")}</p>
              </li>
              {heat.slowest ? (
                <li className="rounded-xl bg-canvas px-4 py-3">
                  <p className="text-xs text-muted">Slowest weekday hour while you&apos;re open</p>
                  <p className="text-[15px] font-semibold text-ink">
                    {WEEKDAYS[heat.slowest.weekday]} at {hourLabel(heat.slowest.hour)}
                  </p>
                  <p className="text-[13px] text-muted">
                    {pluralize(heat.slowest.visits, "member visit")}.{" "}
                    <Link href="/dashboard/promotions?enable=slow_hours" className="font-medium text-ink-2 underline underline-offset-2">
                      Fill it with a slow-hours boost
                    </Link>
                  </p>
                </li>
              ) : null}
            </ul>
          ) : null}
          <Heatmap
            rows={WEEKDAYS_SHORT}
            columns={hours.map(hourLabel)}
            values={heat.values}
            unit="visits"
            ariaLabel={`Heatmap of member visits by weekday and hour over the last ${heatDays} days`}
          />
        </div>
      </ChartFrame>

      {/* The definitions run much longer than the reward stats, so each card keeps its own height. */}
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <Card>
          <CardHeader title="Rewards" description="All time. Outstanding rewards are a promise you still owe." />
          <CardBody className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <Fact label="Earned" value={formatNumber(rewards.earned)} />
              <Fact
                label="Redeemed"
                value={formatNumber(rewards.redeemed)}
                note={`${formatPercent(rewards.redemptionRate, 0)} redemption rate`}
              />
              <Fact label="Cost so far" value={formatMoney(rewards.costCents)} note="Redeemed × your reward cost" />
              <Fact
                label="Outstanding"
                value={formatNumber(rewards.outstanding)}
                note={`Worth ${formatMoney(rewards.outstandingValueCents)} to customers, about ${formatMoney(rewards.outstandingCostCents)} to you`}
              />
              <Fact
                label="Expiring soon"
                value={formatNumber(rewards.expiringSoon)}
                note="In the next 14 days"
              />
              <Fact label="Expired unused" value={formatNumber(rewards.expired)} />
            </dl>
            <SegmentedBar
              segments={[
                { label: "Redeemed", value: rewards.redeemed, color: "series-1" },
                { label: "Waiting to be used", value: rewards.outstanding, color: "series-2" },
                { label: "Expired unused", value: rewards.expired, color: "muted" },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="How we calculate this" />
          <CardBody>
            <dl className="flex flex-col gap-3 text-[13px]">
              <Definition term="Member revenue">
                Revenue from visits recorded through Loop. We use the order amount when staff enter one, and your average
                order value of {formatMoney(business.avgOrderValueCents, { alwaysCents: true })} per visit otherwise, so
                treat it as an estimate.
              </Definition>
              <Definition term="Campaign revenue">
                Revenue from visits by people who got a message, within {business.settings.conversionWindowDays} days of
                it.
              </Definition>
              <Definition term="Extra revenue (“revenue Loop brought you”)">
                Promotion revenue beyond what would have happened anyway. Each promotion holds back a random group that
                gets nothing; their visit rate is the baseline. This is the honest number, so it&apos;s the headline on
                your home page.
              </Definition>
              <Definition term="Reward cost">Rewards redeemed × the cost per reward you set in Program.</Definition>
              <Definition term="Net return">
                Extra revenue minus reward and offer cost. Your Loop subscription isn&apos;t subtracted here.
              </Definition>
            </dl>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Do members keep coming back?"
          description="Each row is the group that joined in one month. Each cell is the share of that group who visited in that month after joining."
        />
        <CardBody>
          {cohorts.length === 0 ? (
            <p className="text-[13px] text-muted">No members yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-separate border-spacing-1 text-sm">
                <thead className="text-[13px] text-muted">
                  <tr>
                    <th scope="col" className="px-2 py-1 text-left font-medium">
                      Joined
                    </th>
                    <th scope="col" className="px-2 py-1 text-right font-medium">
                      Members
                    </th>
                    {Array.from({ length: longestCohort }, (_, offset) => (
                      <th key={offset} scope="col" className="px-2 py-1 text-center font-medium">
                        {offset === 0 ? "Same month" : `+${offset} mo`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cohorts.map((cohort) => (
                    <tr key={cohort.cohort}>
                      <th scope="row" className="px-2 py-1.5 text-left font-medium whitespace-nowrap text-ink">
                        {cohortLabel(cohort.cohort)}
                      </th>
                      <td className="px-2 py-1.5 text-right tabular-nums text-ink-2">{formatNumber(cohort.size)}</td>
                      {Array.from({ length: longestCohort }, (_, offset) => {
                        const value = cohort.retained[offset];
                        if (value === undefined) return <td key={offset} className="rounded-md bg-canvas" />;
                        const style = {
                          background: `color-mix(in srgb, var(--color-series-1) ${Math.round(value * 80)}%, white)`,
                        } as CSSProperties;
                        return (
                          <td
                            key={offset}
                            style={style}
                            className="rounded-md px-2 py-1.5 text-center tabular-nums text-ink"
                          >
                            {formatPercent(value, 0)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 flex items-start gap-2 text-[13px] text-muted">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Darker means more of that group came in. The most recent month is still in progress, so its numbers will rise.
          </p>
        </CardBody>
      </Card>

      <MonthlySummary months={months} />

      <Card>
        <CardHeader
          title="Promotion performance"
          description={`Messages from the last ${campaignDays} days. Extra revenue across measured promotions: ${formatMoney(incremental)}.`}
          action={
            <Link href="/dashboard/promotions" className="text-[13px] font-medium text-ink-2 hover:underline">
              All promotions
            </Link>
          }
        />
        {campaigns.length === 0 ? (
          <CardBody>
            <p className="text-[13px] text-muted">No promotion has sent a message in this period.</p>
          </CardBody>
        ) : (
          <div className="overflow-x-auto pt-3 pb-2">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="text-[13px] text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-5 py-2 font-medium">
                    Campaign
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Sent
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Came back
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Holdout came back
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Lift
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Confidence
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Extra revenue
                  </th>
                  <th scope="col" className="px-5 py-2 text-right font-medium">
                    Offer cost
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {campaigns.map((entry) => {
                  const marketing = entry.campaign.messageKind === "marketing";
                  return (
                    <tr key={entry.campaign.id} className="hover:bg-canvas">
                      <td className="px-5 py-2.5">
                        <Link href={`/dashboard/promotions/${entry.campaign.id}`} className="font-medium text-ink hover:underline">
                          {entry.campaign.name}
                        </Link>
                        <p className="text-xs text-muted">
                          {entry.campaign.kind === "automation" ? "Automation" : "Broadcast"} ·{" "}
                          {marketing ? "Promotion" : "Card update"}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(entry.sent)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {marketing && entry.sent > 0 ? formatPercent(entry.lift.treatedRate, 0) : "–"}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {entry.lift.holdoutRate === null ? "–" : `${formatPercent(entry.lift.holdoutRate, 0)} of ${entry.holdout}`}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                        {entry.lift.liftPoints === null ? "–" : formatPoints(entry.lift.liftPoints)}
                      </td>
                      <td className="px-3 py-2.5">
                        {entry.lift.liftPoints === null ? (
                          <span className="text-xs text-muted">{marketing ? "No holdout group" : "Not measured"}</span>
                        ) : (
                          <ConfidenceBadge confidence={entry.lift.confidence} />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {entry.incrementalRevenueCents === null ? "–" : formatMoney(entry.incrementalRevenueCents)}
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">
                        {entry.offerCostCents > 0 ? formatMoney(entry.offerCostCents) : "–"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function Fact({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-xl font-semibold tracking-tight text-ink">{value}</dd>
      {note ? <dd className="text-xs text-muted">{note}</dd> : null}
    </div>
  );
}

function Definition({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-ink">{term}</dt>
      <dd className="mt-0.5 text-muted">{children}</dd>
    </div>
  );
}
