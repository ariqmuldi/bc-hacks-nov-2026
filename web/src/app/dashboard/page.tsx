import { ArrowRight, Lightbulb, Megaphone, Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BarList, Sparkline } from "@/components/charts/bar-list";
import { ChartFrame } from "@/components/charts/chart-frame";
import { TimeSeriesChart } from "@/components/charts/time-series";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import type { Segment } from "@/lib/db/json-types";
import { SEGMENT_DESCRIPTIONS, SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { relativeChange } from "@/lib/domain/stats";
import { formatMoney, formatMoneyCompact, formatNumber } from "@/lib/format";
import {
  RANGES,
  RANGE_COMPARISON,
  RANGE_LABELS,
  dailySeries,
  membership,
  overview,
  periodsFor,
  roiSummary,
} from "@/lib/services/analytics";
import type { RangeKey } from "@/lib/services/analytics";
import { segmentCounts } from "@/lib/services/customers";
import { recommendations } from "@/lib/services/recommendations";
import { DAY_MS } from "@/lib/time";
import { LiveFeed } from "./_components/live-feed";
import { getFeed } from "./actions";

export const metadata: Metadata = { title: "Home" };

function parseRange(value: string | string[] | undefined): RangeKey {
  return RANGES.find((range) => range === value) ?? "30d";
}

export default function DashboardHome(props: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home searchParams={props.searchParams} />
    </Suspense>
  );
}

const SNAPSHOT_SEGMENTS: Segment[] = ["regular", "vip", "new", "close_to_reward", "reward_waiting", "at_risk", "lapsed"];

async function Home({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  const { business, program, user } = await requireBusiness();
  const range = parseRange((await searchParams).range);
  const db = await getDb();
  const now = new Date();
  const { current, previous } = periodsFor(range, now, business.timezone);
  const chartDays = range === "90d" ? 90 : range === "7d" ? 14 : 30;
  const roiDays = range === "90d" ? 90 : 30;

  const stats = await overview(db, business, current);
  const before = await overview(db, business, previous);
  const roi = await roiSummary(db, business, program, new Date(now.getTime() - roiDays * DAY_MS));
  const members = await membership(db, business, now);
  const series = await dailySeries(db, business, chartDays, now);
  const counts = await segmentCounts(db, business, program, now);
  const suggestions = await recommendations(db, business, program, now);
  const feed = await getFeed(12);

  const comparison = RANGE_COMPARISON[range];
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <PageHeader
        title={`Hi ${firstName}`}
        description={`Here's how ${business.name} is doing.`}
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

      <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          emphasis
          label={`Revenue Loop brought you · last ${roiDays} days`}
          value={formatMoneyCompact(roi.incrementalRevenueCents)}
          hint={
            roi.messagesSent === 0
              ? "No campaigns have sent yet."
              : `Visits beyond what holdout groups predict, from ${formatNumber(roi.messagesSent)} messages.`
          }
        />
        <StatTile
          label={`Member revenue · ${RANGE_LABELS[range].toLowerCase()}`}
          value={formatMoneyCompact(stats.memberRevenueCents)}
          delta={relativeChange(stats.memberRevenueCents, before.memberRevenueCents)}
          deltaLabel={comparison}
          hint={stats.estimatedShare > 0.5 ? "Mostly estimated from your average order value." : undefined}
          trend={<Sparkline values={series.slice(-14).map((point) => point.revenueCents)} ariaLabel="Revenue, last 14 days" />}
        />
        <StatTile
          label={`Visits · ${RANGE_LABELS[range].toLowerCase()}`}
          value={formatNumber(stats.visits)}
          delta={relativeChange(stats.visits, before.visits)}
          deltaLabel={comparison}
          trend={<Sparkline values={series.slice(-14).map((point) => point.visits)} ariaLabel="Visits, last 14 days" />}
        />
        <StatTile
          label={`New members · ${RANGE_LABELS[range].toLowerCase()}`}
          value={formatNumber(stats.newMembers)}
          delta={relativeChange(stats.newMembers, before.newMembers)}
          deltaLabel={comparison}
          hint={`${formatNumber(members.active)} active cards in total`}
        />
      </section>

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

        <Card>
          <CardHeader
            title="Live activity"
            description="Taps, joins and redemptions as they happen"
            action={
              <Link href="/dashboard/activity" className="text-[13px] font-medium text-ink-2 hover:underline">
                See all
              </Link>
            }
          />
          <div className="pt-3 pb-2">
            <LiveFeed initial={feed} initialNow={now.getTime()} />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="Suggested next steps"
            description="Based on your customers' behavior in the last few weeks"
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

        <Card>
          <CardHeader
            title="Who your members are"
            description={`${formatNumber(counts.all)} active cards · ${formatNumber(stats.rewardsRedeemed)} rewards redeemed ${RANGE_LABELS[range].toLowerCase()}`}
            action={
              <Link href="/dashboard/customers" className="text-[13px] font-medium text-ink-2 hover:underline">
                All customers
              </Link>
            }
          />
          <CardBody>
            <BarList
              max={Math.max(1, counts.all)}
              items={SNAPSHOT_SEGMENTS.map((segment) => ({
                label: SEGMENT_LABELS[segment],
                value: counts[segment],
                display: formatNumber(counts[segment]),
                note: SEGMENT_DESCRIPTIONS[segment],
                color: segment === "at_risk" || segment === "lapsed" ? ("muted" as const) : ("series-1" as const),
              }))}
            />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
