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
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { relativeChange } from "@/lib/domain/stats";
import { formatMoney, formatMoneyCompact, formatNumber } from "@/lib/format";
import {
  RANGE_COMPARISON,
  RANGE_LABELS,
  dailySeries,
  membership,
  overview,
  periodsFor,
  roiSummary,
} from "@/lib/services/analytics";
import { recommendations } from "@/lib/services/recommendations";
import { DAY_MS } from "@/lib/time";
import { LiveFeed } from "./_components/live-feed";
import { getFeed } from "./actions";

export const metadata: Metadata = { title: "Home" };

export default function DashboardHome() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const { business, program, user } = await requireBusiness();
  const db = await getDb();
  const now = new Date();
  const { current, previous } = periodsFor("30d", now, business.timezone);

  const stats = await overview(db, business, current);
  const before = await overview(db, business, previous);
  const roi = await roiSummary(db, business, program, new Date(now.getTime() - 30 * DAY_MS));
  const members = await membership(db, business, now);
  const series = await dailySeries(db, business, 30, now);
  const suggestions = await recommendations(db, business, program, now);
  const feed = await getFeed();

  const comparison = RANGE_COMPARISON["30d"];
  const rangeLabel = RANGE_LABELS["30d"].toLowerCase();
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <PageHeader title={`Hi ${firstName}`} />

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

      <section aria-label="Key numbers" className="grid gap-4 md:grid-cols-3">
        <StatTile
          emphasis
          label={`Revenue Loop brought you · ${rangeLabel}`}
          value={formatMoneyCompact(roi.incrementalRevenueCents)}
          hint={
            roi.messagesSent === 0
              ? "No promotions have sent yet."
              : `Extra sales from your ${formatNumber(roi.messagesSent)} messages.`
          }
        />
        <StatTile
          label={`Visits · ${rangeLabel}`}
          value={formatNumber(stats.visits)}
          delta={relativeChange(stats.visits, before.visits)}
          deltaLabel={comparison}
          trend={<Sparkline values={series.slice(-14).map((point) => point.visits)} ariaLabel="Visits, last 14 days" />}
        />
        <StatTile
          label={`New members · ${rangeLabel}`}
          value={formatNumber(stats.newMembers)}
          delta={relativeChange(stats.newMembers, before.newMembers)}
          deltaLabel={comparison}
          hint={`${formatNumber(members.active)} active cards in total`}
        />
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
          subtitle={`Last 30 days · ${formatNumber(series.reduce((sum, point) => sum + point.visits, 0))} visits`}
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
            ariaLabel={`Bar chart of member visits per day over the last 30 days`}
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
    </>
  );
}
