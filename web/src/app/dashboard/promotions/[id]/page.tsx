import { ArrowLeft, Clock, Send, ShieldCheck, TriangleAlert, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { BarList } from "@/components/charts/bar-list";
import { Badge, Card, CardBody, CardHeader, PageSkeleton } from "@/components/ui/card";
import type { BadgeTone } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import type { CampaignTrigger, Segment } from "@/lib/db/json-types";
import { findTemplate } from "@/lib/domain/campaign-templates";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { rewardInSentence, toFriendlyTags } from "@/lib/domain/message-text";
import { draftsFromSpots, MAP_FALLBACK_CENTER, spotName } from "@/lib/domain/nearby-spots";
import type { LatLng } from "@/lib/domain/nearby-spots";
import { describeWindow } from "@/lib/domain/promotion-triggers";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { campaignStats } from "@/lib/services/analytics";
import type { CampaignStats } from "@/lib/services/analytics";
import { campaignMessages, skipReasonLabel } from "@/lib/services/campaigns";
import type { CampaignMessageRow } from "@/lib/services/campaigns";
import { formatClock, formatDateTime, formatRelative } from "@/lib/time";
import { AutomationSwitch } from "../_components/automation-switch";
import { CampaignStatusBadge, ConfidenceBadge, KindBadge, formatPoints, triggerLabel } from "../_components/campaign-bits";
import { LazySpotMap } from "../_components/lazy-spot-map";
import { cancelBroadcastAction, promoteVariantAction, sendBroadcastAction } from "../actions";
import { CampaignEditor } from "./_components/campaign-editor";

export const metadata: Metadata = { title: "Promotion" };

export default function CampaignPage(props: PageProps<"/dashboard/promotions/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CampaignDetail params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

const NOTICES: Record<string, string> = {
  sent: "Sent.",
  scheduled: "Scheduled.",
  draft: "Saved as a draft.",
};

async function CampaignDetail({ params, searchParams }: Pick<PageProps<"/dashboard/promotions/[id]">, "params" | "searchParams">) {
  const { business, program } = await requireBusiness();
  const { id } = await params;
  const query = await searchParams;
  const notice = typeof query.notice === "string" ? NOTICES[query.notice] : undefined;
  const db = await getDb();
  const now = new Date();
  const [entry] = await campaignStats(db, business, program, { campaignId: id });
  if (!entry) notFound();
  const { campaign } = entry;
  // Who got a nearby promotion, and when, would say when they were near a spot: totals only (SEC-12).
  const nearby = campaign.trigger.type === "nearby";
  const log = nearby ? [] : await campaignMessages(db, business.id, campaign.id, 10);
  const template = findTemplate(campaign.templateKey);
  const tz = business.timezone;
  const automation = campaign.kind === "automation";
  const unsent = campaign.status === "draft" || campaign.status === "scheduled";
  const ended = campaign.status === "archived";
  const editable = (automation && !ended) || unsent;
  const marketing = campaign.messageKind === "marketing";

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/dashboard/promotions" className="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Promotions
        </Link>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{campaign.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <CampaignStatusBadge campaign={campaign} />
              <KindBadge campaign={campaign} />
              <Badge>{campaign.trigger.type === "nearby" ? "Near a spot" : automation ? "Automatic" : "Once"}</Badge>
              {campaign.variants.length > 1 ? <Badge tone="info">A/B test</Badge> : null}
            </div>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              {automation
                ? triggerLabel(campaign)
                : `To ${SEGMENT_LABELS[campaign.audience.segment].toLowerCase()}${
                    campaign.sentAt ? `, sent ${formatDateTime(campaign.sentAt, tz)}` : ""
                  }.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {automation && !ended ? (
              <div className="flex items-center gap-2 text-sm text-ink-2">
                <span aria-hidden="true">{campaign.status === "active" ? "On" : "Off"}</span>
                <AutomationSwitch campaignId={campaign.id} active={campaign.status === "active"} name={campaign.name} />
              </div>
            ) : null}
            {!automation && unsent ? (
              <>
                <form action={cancelBroadcastAction}>
                  <input type="hidden" name="campaignId" value={campaign.id} />
                  <SubmitButton variant="danger" pendingLabel="Cancelling…">
                    Cancel broadcast
                  </SubmitButton>
                </form>
                <form action={sendBroadcastAction}>
                  <input type="hidden" name="campaignId" value={campaign.id} />
                  <SubmitButton variant="brand" pendingLabel="Sending…">
                    <Send aria-hidden="true" />
                    Send now
                  </SubmitButton>
                </form>
              </>
            ) : null}
          </div>
        </header>
      </div>

      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}

      {campaign.pausedReason ? (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad-soft px-4 py-3 text-sm text-bad">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {campaign.pausedReason}
        </p>
      ) : null}

      {campaign.status === "scheduled" && campaign.scheduledFor ? (
        <p className="flex items-center gap-2 rounded-xl border border-info/25 bg-info-soft px-4 py-3 text-sm text-info">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          Goes out {formatDateTime(campaign.scheduledFor, tz)} ({formatRelative(campaign.scheduledFor, now)}).
        </p>
      ) : null}

      {campaign.trigger.type === "nearby" ? (
        <NearbySpots
          trigger={campaign.trigger}
          segment={campaign.audience.segment}
          shop={business.latitude !== null && business.longitude !== null ? { latitude: business.latitude, longitude: business.longitude } : null}
        />
      ) : null}

      <Results entry={entry} marketing={marketing} timeZone={tz} />

      {campaign.variants.length > 1 ? <VariantTest entry={entry} /> : null}

      <Card>
        <CardHeader
          title={editable ? "Message and settings" : "Message"}
          description={editable ? undefined : "Already sent, can't be changed."}
        />
        <CardBody>
          {editable ? (
            <CampaignEditor
              campaign={{
                id: campaign.id,
                kind: campaign.kind,
                messageKind: campaign.messageKind,
                variants: campaign.variants,
                offerTemplate: campaign.offerTemplate,
                holdoutPercent: campaign.holdoutPercent,
                priority: campaign.priority,
                cooldownDays: campaign.cooldownDays,
                weeklyBudgetCents: campaign.weeklyBudgetCents,
              }}
              suggestedAlternate={template?.alternateBody ?? ""}
              businessName={business.name}
              vars={{
                business: business.name,
                firstName: "Sam",
                stamps: Math.max(1, program.stampsRequired - 1),
                required: program.stampsRequired,
                reward: rewardInSentence(program.rewardTitle),
                expiryDate: "Sunday",
              }}
            />
          ) : (
            <div className="flex flex-col gap-3">
              {campaign.variants.map((variant) => (
                <p key={variant.id} className="rounded-xl bg-canvas px-3 py-2 text-sm text-ink-2">
                  {campaign.variants.length > 1 ? (
                    <span className="mr-2 font-semibold text-ink">Version {variant.id.toUpperCase()}</span>
                  ) : null}
                  {toFriendlyTags(variant.body)}
                </p>
              ))}
              {campaign.offerTemplate ? (
                <p className="text-[13px] text-muted">
                  Perk: {campaign.offerTemplate.title} ({OFFER_KIND_LABELS[campaign.offerTemplate.kind]}) · Holdout{" "}
                  {campaign.holdoutPercent}%
                </p>
              ) : (
                <p className="text-[13px] text-muted">Holdout {campaign.holdoutPercent}%</p>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {nearby ? (
        <Card>
          <CardHeader title="Recent messages" />
          <CardBody>
            <p className="flex items-start gap-2 text-[13px] text-muted">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden="true" />
              To protect members&rsquo; privacy, Loop shows only totals for nearby promotions.
            </p>
          </CardBody>
        </Card>
      ) : (
        <MessageLog rows={log} now={now} timeZone={tz} showVersion={campaign.variants.length > 1} />
      )}
    </>
  );
}

function Results({
  entry,
  marketing,
  timeZone,
}: {
  entry: CampaignStats;
  marketing: boolean;
  timeZone: string;
}) {
  const { campaign, lift } = entry;
  const total = entry.sent + entry.holdout;
  if (total === 0 && entry.queued === 0 && entry.skipped === 0) {
    return (
      <Card>
        <CardHeader title="Results" />
        <CardBody>
          <p className="text-[13px] text-muted">
            {campaign.kind === "automation"
              ? campaign.status === "active"
                ? "Nothing sent yet."
                : "Switched off."
              : "Not sent yet."}
          </p>
        </CardBody>
      </Card>
    );
  }
  if (!marketing) {
    return (
      <Card>
        <CardHeader title="Results" />
        <CardBody>
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <Fact label="Sent" value={formatNumber(entry.sent)} />
            {entry.queued > 0 ? <Fact label="Waiting" value={formatNumber(entry.queued)} /> : null}
            {entry.lastSentAt ? <Fact label="Last sent" value={formatDateTime(entry.lastSentAt, timeZone)} /> : null}
          </dl>
        </CardBody>
      </Card>
    );
  }

  const net = entry.incrementalRevenueCents === null ? null : entry.incrementalRevenueCents - entry.offerCostCents;
  return (
    <Card>
      <CardHeader title="Results" description={`Came back within ${campaign.conversionWindowDays} days`} />
      <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <BarList
            max={Math.max(lift.treatedRate, lift.holdoutRate ?? 0, 0.01)}
            items={[
              {
                label: "Got the message",
                value: lift.treatedRate,
                display: entry.sent > 0 ? formatPercent(lift.treatedRate, 0) : "–",
                note: `${formatNumber(entry.converted)} of ${formatNumber(entry.sent)}`,
                color: "series-1",
              },
              {
                label: "Holdout (no message)",
                value: lift.holdoutRate ?? 0,
                display: lift.holdoutRate === null ? "–" : formatPercent(lift.holdoutRate, 0),
                note:
                  lift.holdoutRate !== null
                    ? `${formatNumber(entry.holdoutConverted)} of ${formatNumber(entry.holdout)}`
                    : campaign.holdoutPercent > 0
                      ? "No one held out yet"
                      : "No holdout group",
                color: "muted",
              },
            ]}
          />
          {lift.liftPoints !== null ? (
            <div className="rounded-xl bg-canvas p-4">
              <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
                <span className="text-2xl font-semibold tracking-tight">{formatPoints(lift.liftPoints)}</span>
                lift from this message
                <ConfidenceBadge confidence={lift.confidence} />
              </p>
            </div>
          ) : null}
        </div>

        <dl className="grid content-start gap-x-6 gap-y-4 sm:grid-cols-2">
          <Fact
            label="Extra visits"
            value={lift.incrementalVisits === null ? "–" : formatSigned(lift.incrementalVisits)}
          />
          <Fact
            label="Extra revenue"
            value={entry.incrementalRevenueCents === null ? "–" : formatMoney(entry.incrementalRevenueCents)}
          />
          <Fact
            label="Offer cost"
            value={formatMoney(entry.offerCostCents)}
            note={campaign.offerTemplate ? `${formatNumber(entry.offersRedeemed)} used` : undefined}
          />
          <Fact
            label="Net return"
            value={net === null ? "–" : formatMoney(net)}
          />
          <Fact
            label="Revenue from recipients"
            value={formatMoney(entry.campaignRevenueCents)}
          />
          <Fact
            label="Cards removed"
            value={formatNumber(entry.removals)}
            note="Within 48 hours"
          />
          {entry.queued > 0 ? (
            <Fact label="Waiting" value={formatNumber(entry.queued)} note="Until quiet hours end" />
          ) : null}
          {entry.skipped > 0 ? (
            <Fact label="Skipped" value={formatNumber(entry.skipped)} />
          ) : null}
        </dl>
      </CardBody>
    </Card>
  );
}

function formatSigned(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("en-CA")}`;
}

function VariantTest({ entry }: { entry: CampaignStats }) {
  const { campaign, variants, winner } = entry;
  const totalWeight = campaign.variants.reduce((sum, variant) => sum + Math.max(0, variant.weight), 0);
  const leading = winner ? variants.find((variant) => variant.id === winner.winnerId) : undefined;
  const alreadyPromoted = campaign.variants.filter((variant) => variant.weight > 0).length <= 1;
  return (
    <Card>
      <CardHeader title="Wording test" />
      <CardBody className="flex flex-col gap-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="text-[13px] text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Version
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Message
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Share of sends
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Sent
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Came back
                </th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Rate
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {variants.map((variant) => {
                const weight = campaign.variants.find((item) => item.id === variant.id)?.weight ?? 0;
                return (
                  <tr key={variant.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className="font-semibold text-ink">{variant.id.toUpperCase()}</span>
                      {leading?.id === variant.id ? (
                        <Badge tone="good" className="ml-2">
                          <Trophy aria-hidden="true" />
                          Leading
                        </Badge>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-ink-2">{toFriendlyTags(variant.body)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {totalWeight > 0 ? formatPercent(Math.max(0, weight) / totalWeight, 0) : "–"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(variant.sent)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(variant.converted)}</td>
                    <td className="py-2.5 pl-3 text-right font-medium tabular-nums">
                      {variant.sent > 0 ? formatPercent(variant.rate, 0) : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {winner && leading ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-canvas p-4">
            <div className="min-w-0 flex-1 basis-64">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                Version {leading.id.toUpperCase()} is ahead
                <ConfidenceBadge confidence={winner.confidence} />
              </p>
            </div>
            {alreadyPromoted ? (
              <p className="text-[13px] text-muted">Everyone now gets one version.</p>
            ) : (
              <form action={promoteVariantAction}>
                <input type="hidden" name="campaignId" value={campaign.id} />
                <input type="hidden" name="variantId" value={leading.id} />
                <SubmitButton variant="secondary" pendingLabel="Switching…">
                  Send everyone version {leading.id.toUpperCase()}
                </SubmitButton>
              </form>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-muted">Not enough sends yet.</p>
        )}
      </CardBody>
    </Card>
  );
}

const LOG_STATUS: Record<CampaignMessageRow["status"], { label: string; tone: BadgeTone }> = {
  sent: { label: "Sent", tone: "good" },
  holdout: { label: "Held out", tone: "info" },
  queued: { label: "Waiting", tone: "warn" },
  skipped: { label: "Not sent", tone: "neutral" },
};

function MessageLog({ rows, now, timeZone, showVersion }: { rows: CampaignMessageRow[]; now: Date; timeZone: string; showVersion: boolean }) {
  return (
    <Card>
      <CardHeader title="Recent messages" description="Latest 10" />
      {rows.length === 0 ? (
        <CardBody>
          <p className="text-[13px] text-muted">No messages yet.</p>
        </CardBody>
      ) : (
        <div className="overflow-x-auto pt-3 pb-2">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-[13px] text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-5 py-2 font-medium">
                  Customer
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  What happened
                </th>
                {showVersion ? (
                  <th scope="col" className="px-3 py-2 font-medium">
                    Version
                  </th>
                ) : null}
                <th scope="col" className="px-3 py-2 font-medium">
                  When
                </th>
                <th scope="col" className="px-5 py-2 font-medium">
                  Came back
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => {
                const status = LOG_STATUS[row.status];
                return (
                  <tr key={row.id}>
                    <td className="px-5 py-2">
                      <Link href={`/dashboard/customers/${row.cardId}`} className="font-medium text-ink hover:underline">
                        {row.customer ?? `Member ${row.scanCode.slice(-4)}`}
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {row.status === "skipped" ? (
                        <span className="ml-2 text-xs text-muted">{skipReasonLabel(row.skipReason)}</span>
                      ) : null}
                      {row.status === "queued" && row.scheduledFor ? (
                        <span className="ml-2 text-xs text-muted">until {formatDateTime(row.scheduledFor, timeZone)}</span>
                      ) : null}
                    </td>
                    {showVersion ? <td className="px-3 py-2 text-ink-2">{row.variantId?.toUpperCase() ?? "–"}</td> : null}
                    <td className="px-3 py-2 whitespace-nowrap text-ink-2">{formatDateTime(row.sentAt ?? row.createdAt, timeZone)}</td>
                    <td className="px-5 py-2 whitespace-nowrap text-ink-2">
                      {row.convertedAt ? formatRelative(row.convertedAt, now) : <span className="text-faint">–</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Fact({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-lg font-semibold text-ink">{value}</dd>
      {note ? <dd className="text-xs text-muted">{note}</dd> : null}
    </div>
  );
}

const hourText = (hour: number) => formatClock(`${String(hour).padStart(2, "0")}:00`);

/** Where and when a nearby promotion can fire, on a map the owner can look at but not change. */
function NearbySpots({
  trigger,
  segment,
  shop,
}: {
  trigger: Extract<CampaignTrigger, { type: "nearby" }>;
  segment: Segment;
  shop: LatLng | null;
}) {
  const spots = draftsFromSpots(trigger.spots);
  return (
    <Card>
      <CardHeader
        title="Where it fires"
        description={`${spots.length} ${spots.length === 1 ? "spot" : "spots"} · ${
          trigger.activeHours ? describeWindow(trigger.activeHours, hourText) : "Any time"
        } · ${SEGMENT_LABELS[segment]}`}
      />
      <CardBody className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="h-64 w-full overflow-hidden rounded-xl border border-line sm:h-80">
          <LazySpotMap
            className="size-full"
            readOnly
            label={`Map of this promotion's ${spots.length === 1 ? "spot" : "spots"}`}
            center={spots[0] ?? shop ?? MAP_FALLBACK_CENTER}
            shop={shop}
            spots={spots}
          />
        </div>
        <div className="flex flex-col gap-4">
          <ol className="flex flex-col gap-2">
            {spots.map((spot, index) => (
              <li key={spot.key} className="flex items-center gap-3 text-sm">
                <span
                  className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{spotName(spot, index)}</span>
                <span className="tabular-nums text-muted">{spot.radiusMeters} m</span>
              </li>
            ))}
          </ol>
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">When it counts</dt>
              <dd className="text-ink">{trigger.activeHours ? describeWindow(trigger.activeHours, hourText) : "Any time"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Who can get it</dt>
              <dd className="text-ink">{SEGMENT_LABELS[segment]}, with nearby alerts on in the Loop iPhone app</dd>
            </div>
          </dl>
          <p className="flex items-start gap-2 text-[13px] text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden="true" />
            At most once a day per person, never in quiet hours. Loop never learns where anyone is.
          </p>
        </div>
      </CardBody>
    </Card>
  );
}
