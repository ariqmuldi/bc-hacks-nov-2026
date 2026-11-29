import { Info } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { BarList, SegmentedBar } from "@/components/charts/bar-list";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getDb } from "@/lib/db/client";
import type { Segment } from "@/lib/db/json-types";
import type { Business, Program } from "@/lib/db/schema";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import {
  cohortRetention,
  engagement,
  joinSources,
  membership,
  monthlySummary,
  rewardStats,
} from "@/lib/services/analytics";
import { segmentCounts } from "@/lib/services/customers";
import { MonthlySummary } from "./monthly-summary";

const SOURCE_LABELS: Record<string, string> = {
  tap: "Tap at the counter",
  qr: "Counter QR code",
  app: "Loop app",
  staff: "Added by staff",
  referral: "Referral",
};

const SLIPPING_SEGMENTS: Segment[] = ["at_risk", "lapsed"];

function cohortLabel(cohort: string): string {
  const [year, month] = cohort.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 15)),
  );
}

/** Everything about the business as a whole: members, engagement, busy hours, rewards and retention. */
export async function BusinessAnalytics({ business, program, now }: { business: Business; program: Program; now: Date }) {
  const db = await getDb();
  const members = await membership(db, business, now);
  const engaged = await engagement(db, business, now);
  const rewards = await rewardStats(db, business, now);
  const sources = await joinSources(db, business);
  const cohorts = await cohortRetention(db, business, now);
  const months = await monthlySummary(db, business, 6, now);
  const counts = await segmentCounts(db, business, program, now);
  const longestCohort = Math.max(0, ...cohorts.map((cohort) => cohort.retained.length));

  return (
    <>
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
              <Definition term="Revenue Loop brought you">
                Extra revenue from your promotions beyond what would have happened anyway, measured against a holdout
                group that got nothing.{" "}
                <Link href="/dashboard/analytics" className="font-medium text-ink-2 underline underline-offset-2">
                  See how each promotion did
                </Link>
                .
              </Definition>
              <Definition term="Reward cost">Rewards redeemed × the cost per reward you set in Program.</Definition>
              <Definition term="Active card">A card that hasn&apos;t been removed from the customer&apos;s phone.</Definition>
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
