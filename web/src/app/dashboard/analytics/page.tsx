import { ArrowRight, Gift } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { BarList } from "@/components/charts/bar-list";
import { ChartFrame } from "@/components/charts/chart-frame";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { toFriendlyTags } from "@/lib/domain/message-text";
import { formatMoney, formatMoneyCompact, formatNumber, formatPercent } from "@/lib/format";
import { campaignStats } from "@/lib/services/analytics";
import type { CampaignStats } from "@/lib/services/analytics";
import { listBusinessOffers } from "@/lib/services/offers";
import type { OfferRow } from "@/lib/services/offers";
import { DAY_MS, formatDateTime } from "@/lib/time";
import { CampaignStatusBadge, ConfidenceBadge, formatPoints, triggerLabel } from "../promotions/_components/campaign-bits";

export const metadata: Metadata = { title: "Promotion analytics" };

const PERIODS = ["30d", "90d", "all"] as const;
type Period = (typeof PERIODS)[number];
const PERIOD_LABELS: Record<Period, string> = { "30d": "Last 30 days", "90d": "Last 90 days", all: "All time" };
const PERIOD_DAYS: Record<Period, number | null> = { "30d": 30, "90d": 90, all: null };

function parsePeriod(value: string | string[] | undefined): Period {
  return PERIODS.find((period) => period === value) ?? "30d";
}

export default function PromotionAnalyticsPage(props: PageProps<"/dashboard/analytics">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PromotionAnalytics searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PromotionAnalytics({ searchParams }: Pick<PageProps<"/dashboard/analytics">, "searchParams">) {
  const { business, program } = await requireBusiness();
  const period = parsePeriod((await searchParams).range);
  const db = await getDb();
  const now = new Date();
  const days = PERIOD_DAYS[period];
  const since = days === null ? undefined : new Date(now.getTime() - days * DAY_MS);

  const [stats, perks] = await Promise.all([
    campaignStats(db, business, program, since ? { since } : {}),
    listBusinessOffers(db, business.id, now),
  ]);
  // Promotions only: card updates answer what a customer did and have no holdout to measure against.
  const promotions = stats
    .filter((entry) => entry.campaign.messageKind === "marketing" && entry.sent + entry.holdout > 0)
    .sort((a, b) => (b.incrementalRevenueCents ?? -Infinity) - (a.incrementalRevenueCents ?? -Infinity));
  const shownPerks = perks.filter((row) => row.status !== "scheduled" && (since === undefined || (row.offer.endsAt ?? now) >= since));

  const sent = promotions.reduce((sum, entry) => sum + entry.sent, 0);
  const converted = promotions.reduce((sum, entry) => sum + entry.converted, 0);
  const heldOut = promotions.reduce((sum, entry) => sum + entry.holdout, 0);
  const heldOutConverted = promotions.reduce((sum, entry) => sum + entry.holdoutConverted, 0);
  const extra = promotions.reduce((sum, entry) => sum + (entry.incrementalRevenueCents ?? 0), 0);
  const offerCost = promotions.reduce((sum, entry) => sum + entry.offerCostCents, 0);
  const measured = promotions.filter((entry) => entry.incrementalRevenueCents !== null);
  const conversionWindow = business.settings.conversionWindowDays;

  return (
    <>
      <PageHeader
        title="Promotion analytics"
        description="How each promotion did: who came back, compared with a holdout group that got nothing."
        actions={
          <LinkTabs
            label="Time range"
            active={period}
            items={PERIODS.map((key) => ({ key, label: PERIOD_LABELS[key], href: `/dashboard/analytics?range=${key}` }))}
          />
        }
      />

      <section aria-labelledby="promo-numbers" className="flex flex-col gap-2">
        <p id="promo-numbers" className="text-[13px] text-muted">
          All promotions · messages sent {PERIOD_LABELS[period].toLowerCase()}
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            emphasis
            label="Extra revenue"
            value={formatMoneyCompact(Math.max(0, extra))}
            hint={measured.length === 0 ? "Nothing measured yet." : `Beyond what the holdout groups predict, across ${measured.length} promotions.`}
          />
          <StatTile label="Messages sent" value={formatNumber(sent)} hint={`${formatNumber(heldOut)} more held out to measure`} />
          <StatTile
            label="Came back"
            value={sent > 0 ? formatPercent(converted / sent, 0) : "–"}
            hint={
              heldOut > 0
                ? `vs ${formatPercent(heldOutConverted / heldOut, 0)} of the holdout groups, within ${conversionWindow} days`
                : `Within ${conversionWindow} days of the message`
            }
          />
          <StatTile
            label="Offer cost"
            value={formatMoneyCompact(offerCost)}
            hint={extra > 0 ? `Net return ${formatMoney(extra - offerCost)}` : "Estimated from your reward cost"}
          />
        </div>
      </section>

      {measured.length > 0 ? (
        <ChartFrame
          title="Extra revenue by promotion"
          subtitle="Only promotions with a holdout group can be measured. Below zero means the holdout group did better."
          table={{
            columns: ["Promotion", "Extra revenue"],
            rows: measured.map((entry) => [entry.campaign.name, formatMoney(entry.incrementalRevenueCents ?? 0)]),
          }}
        >
          <BarList
            items={measured.map((entry) => ({
              label: entry.campaign.name,
              value: Math.max(0, entry.incrementalRevenueCents ?? 0),
              display: formatMoney(entry.incrementalRevenueCents ?? 0),
              color: (entry.incrementalRevenueCents ?? 0) > 0 ? ("series-1" as const) : ("muted" as const),
            }))}
          />
        </ChartFrame>
      ) : null}

      <section aria-labelledby="each-promotion" className="flex flex-col gap-3">
        <div>
          <h2 id="each-promotion" className="text-lg font-semibold text-ink">
            Each promotion
          </h2>
          <p className="text-[13px] text-muted">Best first. Open one to change its wording, offer or holdout.</p>
        </div>
        <Card>
          {promotions.length === 0 ? (
            <EmptyState
              title="No promotion has sent a message in this period"
              description="Switch one on or add your own in Promotions. Results appear as customers come back."
              action={
                <Link href="/dashboard/promotions" className="text-sm font-medium text-ink-2 underline underline-offset-2">
                  Go to Promotions
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-line">
              {promotions.map((entry) => (
                <PromotionResult key={entry.campaign.id} entry={entry} timeZone={business.timezone} />
              ))}
            </ul>
          )}
        </Card>
      </section>

      {shownPerks.length > 0 ? (
        <section aria-labelledby="perks" className="flex flex-col gap-3">
          <div>
            <h2 id="perks" className="text-lg font-semibold text-ink">
              Perks for everyone
            </h2>
            <p className="text-[13px] text-muted">
              Every member gets these, so there&apos;s no holdout group and no lift to measure. Uses show how popular each
              one was.
            </p>
          </div>
          <Card>
            <ul className="divide-y divide-line">
              {shownPerks.map((row) => (
                <PerkResult key={row.offer.id} row={row} timeZone={business.timezone} />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      <Card>
        <CardHeader title="How we measure promotions" />
        <CardBody>
          <dl className="grid gap-x-8 gap-y-3 text-[13px] md:grid-cols-2">
            <Definition term="Came back">
              The share of people who got the message and visited within {conversionWindow} days of it.
            </Definition>
            <Definition term="Holdout group">
              A random share of the people who would have got it, who get nothing instead. How often they come back anyway
              is the baseline.
            </Definition>
            <Definition term="Lift">
              Came back minus the holdout group&apos;s rate, in percentage points. +10 pts means 10 more visits for every 100
              messages.
            </Definition>
            <Definition term="Confidence">
              How sure we are the lift isn&apos;t luck. Small groups give an early signal; it firms up as more people get
              the message.
            </Definition>
            <Definition term="Extra revenue">
              Lift × messages sent × what a returning visit is worth (the amount entered at the till, or your average
              order of {formatMoney(business.avgOrderValueCents, { alwaysCents: true })}).
            </Definition>
            <Definition term="Offer cost">
              Offers used × an estimate from the reward cost you set in Program. Net return is extra revenue minus this.
            </Definition>
          </dl>
        </CardBody>
      </Card>
    </>
  );
}

function PromotionResult({ entry, timeZone }: { entry: CampaignStats; timeZone: string }) {
  const { campaign, lift } = entry;
  const kind = campaign.kind === "broadcast" ? "Once" : campaign.trigger.type === "time_window" ? "Every week" : "Automatic";
  const when =
    campaign.kind === "broadcast"
      ? campaign.sentAt
        ? `Sent ${formatDateTime(campaign.sentAt, timeZone)} · ${SEGMENT_LABELS[campaign.audience.segment]}`
        : SEGMENT_LABELS[campaign.audience.segment]
      : triggerLabel(campaign);
  const winner = entry.winner ? entry.variants.find((variant) => variant.id === entry.winner?.winnerId) : undefined;

  return (
    <li className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold text-ink">{campaign.name}</h3>
            <CampaignStatusBadge campaign={campaign} />
            <Badge tone="neutral">{kind}</Badge>
            {entry.variants.length > 1 ? <Badge tone="info">A/B test</Badge> : null}
          </div>
          <p className="mt-0.5 text-[13px] text-muted">
            {when}
            {campaign.offerTemplate ? ` · Perk: ${campaign.offerTemplate.title}` : ""}
          </p>
        </div>
        <Link
          href={`/dashboard/promotions/${campaign.id}`}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:underline"
        >
          Details
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 xl:grid-cols-6">
        <Metric label="Sent" value={formatNumber(entry.sent)} note={entry.queued > 0 ? `${formatNumber(entry.queued)} waiting for quiet hours` : undefined} />
        <Metric
          label="Came back"
          value={entry.sent > 0 ? formatPercent(lift.treatedRate, 0) : "–"}
          note={`${formatNumber(entry.converted)} of ${formatNumber(entry.sent)}`}
        />
        <Metric
          label="Holdout came back"
          value={lift.holdoutRate === null ? "–" : formatPercent(lift.holdoutRate, 0)}
          note={campaign.holdoutPercent === 0 ? "No holdout group" : `${formatNumber(entry.holdoutConverted)} of ${formatNumber(entry.holdout)}`}
        />
        <Metric
          label="Lift"
          value={lift.liftPoints === null ? "–" : formatPoints(lift.liftPoints)}
          badge={lift.liftPoints === null ? undefined : <ConfidenceBadge confidence={lift.confidence} />}
        />
        <Metric
          label="Extra revenue"
          value={entry.incrementalRevenueCents === null ? "–" : formatMoney(entry.incrementalRevenueCents)}
          note={entry.incrementalRevenueCents === null ? "Can't measure without a holdout" : undefined}
        />
        <Metric
          label="Offers used"
          value={campaign.offerTemplate ? formatNumber(entry.offersRedeemed) : "–"}
          note={entry.offerCostCents > 0 ? `Cost about ${formatMoney(entry.offerCostCents)}` : undefined}
        />
      </dl>

      {entry.variants.length > 1 ? (
        <div className="rounded-xl bg-canvas px-4 py-3 text-[13px]">
          <p className="font-medium text-ink">
            {winner ? `Version ${winner.id.toUpperCase()} is ahead` : "Wording test: no clear winner yet"}
          </p>
          <ul className="mt-1 flex flex-col gap-1 text-ink-2">
            {entry.variants.map((variant) => (
              <li key={variant.id} className="flex flex-wrap gap-x-2">
                <span className="font-medium">{variant.id.toUpperCase()}</span>
                <span className="min-w-0 flex-1 truncate">“{toFriendlyTags(variant.body)}”</span>
                <span className="tabular-nums text-muted">
                  {formatPercent(variant.rate, 0)} came back, of {formatNumber(variant.sent)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {entry.removals > 0 ? (
        <p className="text-[13px] text-bad">
          {formatNumber(entry.removals)} {entry.removals === 1 ? "person" : "people"} removed their card within 48 hours of
          this message.
        </p>
      ) : null}
    </li>
  );
}

function PerkResult({ row, timeZone }: { row: OfferRow; timeZone: string }) {
  const { offer, status, used } = row;
  const detail =
    offer.kind === "bonus_stamps"
      ? `+${offer.value} ${offer.value === 1 ? "stamp" : "stamps"}`
      : offer.kind === "percent_off"
        ? `${offer.value}% off`
        : OFFER_KIND_LABELS[offer.kind];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2">
        <Gift className="size-[18px]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
          {offer.title}
          <Badge tone={status === "active" ? "good" : "neutral"}>{status === "active" ? "On" : "Ended"}</Badge>
          <Badge tone="neutral">{detail}</Badge>
        </p>
        <p className="text-[13px] text-muted">
          Started {formatDateTime(offer.startsAt, timeZone)}
          {offer.endsAt ? ` · ${status === "ended" ? "ended" : "ends"} ${formatDateTime(offer.endsAt, timeZone)}` : " · no end date"}
        </p>
      </div>
      <div className="text-right">
        <p className="text-xl font-semibold tracking-tight text-ink tabular-nums">{formatNumber(used)}</p>
        <p className="text-xs text-muted">{used === 1 ? "use" : "uses"}</p>
      </div>
    </li>
  );
}

function Metric({ label, value, note, badge }: { label: string; value: string; note?: string; badge?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink tabular-nums">
        {value}
        {badge}
      </dd>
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
