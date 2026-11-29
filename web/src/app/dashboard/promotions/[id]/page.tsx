import { ArrowLeft, Clock, Send, TriangleAlert, Trophy } from "lucide-react";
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
import { findTemplate } from "@/lib/domain/campaign-templates";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { rewardInSentence, toFriendlyTags } from "@/lib/domain/message-text";
import { CONFIDENCE_HELP } from "@/lib/domain/stats";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { campaignStats } from "@/lib/services/analytics";
import type { CampaignStats } from "@/lib/services/analytics";
import { campaignMessages, skipReasonLabel } from "@/lib/services/campaigns";
import type { CampaignMessageRow } from "@/lib/services/campaigns";
import { formatDateTime, formatRelative } from "@/lib/time";
import { AutomationSwitch } from "../_components/automation-switch";
import { CampaignStatusBadge, ConfidenceBadge, KindBadge, formatPoints, triggerLabel } from "../_components/campaign-bits";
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
  sent: "Broadcast sent. Messages that fall in quiet hours wait until they end; results fill in as people visit.",
  scheduled: "Broadcast scheduled. You can still change it or cancel it below.",
  draft: "Saved as a draft. Nothing is sent until you press Send now.",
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
  const log = await campaignMessages(db, business.id, campaign.id, 40);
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
              <Badge>{automation ? "Automatic" : "Once"}</Badge>
              {campaign.variants.length > 1 ? <Badge tone="info">A/B test</Badge> : null}
            </div>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              {automation
                ? `${triggerLabel(campaign)}. ${template?.description ?? campaign.description}`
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
          {campaign.pausedReason} Review the wording and the offer, then switch it back on.
        </p>
      ) : null}

      {campaign.status === "scheduled" && campaign.scheduledFor ? (
        <p className="flex items-center gap-2 rounded-xl border border-info/25 bg-info-soft px-4 py-3 text-sm text-info">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          Goes out {formatDateTime(campaign.scheduledFor, tz)} ({formatRelative(campaign.scheduledFor, now)}).
        </p>
      ) : null}

      <Results entry={entry} marketing={marketing} avgOrderValueCents={business.avgOrderValueCents} timeZone={tz} />

      {campaign.variants.length > 1 ? <VariantTest entry={entry} /> : null}

      <Card>
        <CardHeader
          title={editable ? "Message and settings" : "Message"}
          description={
            editable
              ? "Changes apply to messages sent from now on. Every save is recorded in the audit log."
              : "This broadcast already went out, so it can't be changed."
          }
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
                  Offer attached: {campaign.offerTemplate.title} ({OFFER_KIND_LABELS[campaign.offerTemplate.kind]}), valid{" "}
                  {campaign.offerTemplate.validDays} days. Holdout: {campaign.holdoutPercent}%.
                </p>
              ) : (
                <p className="text-[13px] text-muted">No offer attached. Holdout: {campaign.holdoutPercent}%.</p>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <MessageLog rows={log} now={now} timeZone={tz} showVersion={campaign.variants.length > 1} />
    </>
  );
}

function Results({
  entry,
  marketing,
  avgOrderValueCents,
  timeZone,
}: {
  entry: CampaignStats;
  marketing: boolean;
  avgOrderValueCents: number;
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
                ? "Nothing has triggered this automation yet. Results appear after the first message."
                : "This automation is off. Switch it on to start sending."
              : "Not sent yet."}
          </p>
        </CardBody>
      </Card>
    );
  }
  if (!marketing) {
    return (
      <Card>
        <CardHeader title="Results" description="Card updates answer something the customer just did, so there is no holdout group to compare with." />
        <CardBody>
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <Fact label="Sent" value={formatNumber(entry.sent)} />
            {entry.queued > 0 ? <Fact label="Waiting for quiet hours to end" value={formatNumber(entry.queued)} /> : null}
            {entry.lastSentAt ? <Fact label="Last sent" value={formatDateTime(entry.lastSentAt, timeZone)} /> : null}
          </dl>
        </CardBody>
      </Card>
    );
  }

  const net = entry.incrementalRevenueCents === null ? null : entry.incrementalRevenueCents - entry.offerCostCents;
  return (
    <Card>
      <CardHeader
        title="Results"
        description={`Share of people who visited within ${campaign.conversionWindowDays} days. The holdout group got nothing, so the gap between the bars is what the message added.`}
      />
      <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <BarList
            max={Math.max(lift.treatedRate, lift.holdoutRate ?? 0, 0.01)}
            items={[
              {
                label: "Got the message",
                value: lift.treatedRate,
                display: entry.sent > 0 ? formatPercent(lift.treatedRate, 0) : "–",
                note: `${formatNumber(entry.converted)} of ${formatNumber(entry.sent)} came back`,
                color: "series-1",
              },
              {
                label: "Holdout (no message)",
                value: lift.holdoutRate ?? 0,
                display: lift.holdoutRate === null ? "–" : formatPercent(lift.holdoutRate, 0),
                note:
                  lift.holdoutRate !== null
                    ? `${formatNumber(entry.holdoutConverted)} of ${formatNumber(entry.holdout)} came back anyway`
                    : campaign.holdoutPercent > 0
                      ? "Nobody has landed in the holdout group yet, so there is nothing to compare with."
                      : "No holdout group, so the lift can't be measured. Set a holdout % below to start measuring.",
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
              <p className="mt-1 text-[13px] text-muted">{CONFIDENCE_HELP[lift.confidence]}</p>
            </div>
          ) : null}
        </div>

        <dl className="grid content-start gap-x-6 gap-y-4 sm:grid-cols-2">
          <Fact
            label="Extra visits"
            value={lift.incrementalVisits === null ? "–" : formatSigned(lift.incrementalVisits)}
            note="Visits that would not have happened without the message"
          />
          <Fact
            label="Extra revenue"
            value={entry.incrementalRevenueCents === null ? "–" : formatMoney(entry.incrementalRevenueCents)}
            note={`Extra visits × what a visit is worth (about ${formatMoney(avgOrderValueCents, { alwaysCents: true })})`}
          />
          <Fact
            label="Offer cost"
            value={formatMoney(entry.offerCostCents)}
            note={campaign.offerTemplate ? `${formatNumber(entry.offersRedeemed)} offers used, estimated from your reward cost` : "No offer attached"}
          />
          <Fact
            label="Net return"
            value={net === null ? "–" : formatMoney(net)}
            note="Extra revenue minus offer cost"
          />
          <Fact
            label="Revenue from recipients"
            value={formatMoney(entry.campaignRevenueCents)}
            note="All visits by recipients in the window, including ones that would have happened anyway"
          />
          <Fact
            label="Cards removed"
            value={formatNumber(entry.removals)}
            note="Within 48 hours of the message. A promotion pauses itself if this gets high."
          />
          {entry.queued > 0 ? (
            <Fact label="Waiting" value={formatNumber(entry.queued)} note="Held until quiet hours end" />
          ) : null}
          {entry.skipped > 0 ? (
            <Fact label="Skipped" value={formatNumber(entry.skipped)} note="Opted out, at their weekly limit, or over budget" />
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
      <CardHeader
        title="Wording test"
        description="Each customer always gets the same version, so the two groups can be compared fairly."
      />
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
              <p className="mt-0.5 text-[13px] text-muted">{CONFIDENCE_HELP[winner.confidence]}</p>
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
          <p className="text-[13px] text-muted">Not enough sends yet to compare the versions.</p>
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
      <CardHeader title="Recent messages" description="The latest 40, including people who were held out or skipped and why" />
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
