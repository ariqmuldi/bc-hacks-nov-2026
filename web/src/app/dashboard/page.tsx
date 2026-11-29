import { ArrowRight, Lightbulb, Megaphone, Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Sparkline } from "@/components/charts/bar-list";
import { ChartFrame } from "@/components/charts/chart-frame";
import { TimeSeriesChart } from "@/components/charts/time-series";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { relativeChange } from "@/lib/domain/stats";
import { formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";
import {
  RANGES,
  RANGE_COMPARISON,
  RANGE_LABELS,
  dailySeries,
  overview,
  periodsFor,
  rangeDays,
  roiSummary,
} from "@/lib/services/analytics";
import type { RangeKey } from "@/lib/services/analytics";
import { recommendations } from "@/lib/services/recommendations";
import { DAY_MS } from "@/lib/time";
import { BusinessAnalytics } from "./_components/business-analytics";
import { LiveFeed } from "./_components/live-feed";
import { getFeed } from "./actions";

export const metadata: Metadata = { title: "Home" };

export default function DashboardHome(props: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home searchParams={props.searchParams} />
    </Suspense>
  );
}

function parseRange(value: string | string[] | undefined): RangeKey {
  return RANGES.find((range) => range === value) ?? "30d";
}

async function Home({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  const { business, program, user } = await requireBusiness();
  const range = parseRange((await searchParams).range);
  const db = await getDb();
  const now = new Date();
  const { current, previous } = periodsFor(range, now, business.timezone);
  const chartDays = Math.max(14, rangeDays(range));

  const stats = await overview(db, business, current);
  const before = await overview(db, business, previous);
  const roi = await roiSummary(db, business, program, new Date(now.getTime() - Math.max(30, rangeDays(range)) * DAY_MS));
  const series = await dailySeries(db, business, chartDays, now);
  const suggestions = await recommendations(db, business, program, now);
  const feed = await getFeed();

  const comparison = RANGE_COMPARISON[range];
  const rangeLabel = RANGE_LABELS[range].toLowerCase();
  const firstName = user.name.split(" ")[0];
  const estimatedShort =
    stats.estimatedShare >= 0.999
      ? "Estimated from your average order"
      : stats.estimatedShare > 0
        ? `${formatPercent(stats.estimatedShare, 0)} estimated`
        : "Entered at the counter";

  return (
    <>
      <PageHeader
        title={`Hi ${firstName}`}
        description="How your loyalty program is doing. Every chart has a table view with the exact numbers."
        actions={
          <LinkTabs
            label="Time range"
            active={range}
            items={RANGES.map((key) => ({ key, label: RANGE_LABELS[key], href: `/dashboard?range=${key}` }))}
          />
        }
      />

      {business.status !== "live" ? (
        <Card className="border-brand/30 bg-brand-soft">
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Rocket className="mt-0.5 size-5 text-brand-ink" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-ink">You&apos;re almost ready to go live</p>
                <p className="text-[13px] text-ink-2">
                  Finish the setup steps and customers can start joining with a tap today.
                </p>
              </div>
            </div>
            <LinkButton href="/onboarding" variant="brand">
              Finish setup
              <ArrowRight aria-hidden="true" />
            </LinkButton>
          </CardBody>
        </Card>
      ) : null}

      <section aria-labelledby="key-numbers" className="flex flex-col gap-2">
        {/* One caption names the range, so the tiles don't each repeat it. */}
        <p id="key-numbers" className="text-[13px] text-muted">
          Key numbers · {rangeLabel}
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatTile
            emphasis
            label="Revenue Loop brought you"
            value={formatMoneyCompact(roi.incrementalRevenueCents)}
            hint={
              roi.messagesSent === 0
                ? "No promotions have sent yet."
                : `Extra sales from your ${formatNumber(roi.messagesSent)} messages${range === "today" || range === "7d" ? ", last 30 days" : ""}.`
            }
          />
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
            trend={<Sparkline values={series.slice(-14).map((point) => point.visits)} ariaLabel="Visits, last 14 days" />}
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

      <Card>
        <CardHeader
          title="Suggested next steps"
          action={
            <Link href="/dashboard/assistant" className="text-[13px] font-medium text-ink-2 hover:underline">
              Open assistant
            </Link>
          }
        />
        <CardBody className="flex flex-col gap-3">
          {suggestions.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">
              Nothing needs your attention right now. Your automations are covering the basics.
            </p>
          ) : (
            suggestions.map((item) => (
              <div key={item.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-line p-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
                  {item.kind === "campaign" ? (
                    <Megaphone className="size-4" aria-hidden="true" />
                  ) : (
                    <Lightbulb className="size-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-sm font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[13px] text-muted">{item.body}</p>
                  {item.impact ? (
                    <Badge tone="good" className="mt-2">
                      {item.impact}
                    </Badge>
                  ) : null}
                </div>
                <LinkButton href={item.action.href} variant="secondary" size="sm">
                  {item.action.label}
                </LinkButton>
              </div>
            ))
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <ChartFrame
          title="Member visits per day"
          subtitle={`Last ${chartDays} days · ${formatNumber(series.reduce((sum, point) => sum + point.visits, 0))} visits`}
          table={{
            columns: ["Day", "Visits", "New members", "Revenue"],
            rows: series
              .slice()
              .reverse()
              .map((point) => [point.label, point.visits, point.joins, formatMoney(point.revenueCents)]),
          }}
        >
          <TimeSeriesChart
            kind="bars"
            labels={series.map((point) => point.label)}
            series={[{ label: "Visits", color: "series-1", values: series.map((point) => point.visits) }]}
            ariaLabel={`Bar chart of member visits per day over the last ${chartDays} days`}
          />
        </ChartFrame>

        {/* On xl the chart sets the row height; the feed takes that height and scrolls inside. */}
        <Card className="flex flex-col xl:h-0 xl:min-h-full">
          <CardHeader
            title="Live activity"
            description="Taps, joins and redemptions as they happen"
            action={
              <Link href="/dashboard/activity" className="text-[13px] font-medium text-ink-2 hover:underline">
                See all
              </Link>
            }
          />
          <div className="min-h-0 flex-1 overflow-y-auto pt-3 pb-2">
            <LiveFeed initial={feed} initialNow={now.getTime()} />
          </div>
        </Card>
      </div>

      <BusinessAnalytics business={business} program={program} now={now} />
    </>
  );
}
