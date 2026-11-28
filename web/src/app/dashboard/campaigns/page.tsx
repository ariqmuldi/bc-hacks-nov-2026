import { ArrowRight, Clock, MapPin, Megaphone, Plus, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusiness } from "@/lib/auth/dal";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db/client";
import { CAMPAIGN_TEMPLATES, findTemplate } from "@/lib/domain/campaign-templates";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { campaignStats } from "@/lib/services/analytics";
import type { CampaignStats } from "@/lib/services/analytics";
import { formatClock, formatDateTime } from "@/lib/time";
import { AutomationSwitch, ScrollIntoView } from "./_components/automation-switch";
import { CampaignStatusBadge, ConfidenceBadge, KindBadge, formatPoints, triggerLabel } from "./_components/campaign-bits";
import { toggleAutomationAction } from "./actions";

export const metadata: Metadata = { title: "Campaigns" };

export default function CampaignsPage(props: PageProps<"/dashboard/campaigns">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Campaigns searchParams={props.searchParams} />
    </Suspense>
  );
}

function templateOrder(entry: CampaignStats): number {
  const index = CAMPAIGN_TEMPLATES.findIndex((template) => template.key === entry.campaign.templateKey);
  return index < 0 ? CAMPAIGN_TEMPLATES.length : index;
}

const hour = (value: number) => formatClock(`${String(value).padStart(2, "0")}:00`);

async function Campaigns({ searchParams }: Pick<PageProps<"/dashboard/campaigns">, "searchParams">) {
  const { business, program } = await requireBusiness();
  const params = await searchParams;
  const enable = typeof params.enable === "string" ? params.enable : null;
  const notice = typeof params.notice === "string" ? params.notice : null;
  const db = await getDb();
  const stats = await campaignStats(db, business, program);
  const automations = stats
    .filter((entry) => entry.campaign.kind === "automation")
    .sort((a, b) => templateOrder(a) - templateOrder(b));
  const broadcasts = stats
    .filter((entry) => entry.campaign.kind === "broadcast" && entry.campaign.status !== "archived")
    .sort((a, b) => b.campaign.createdAt.getTime() - a.campaign.createdAt.getTime());
  const settings = business.settings;
  const activeCount = automations.filter((entry) => entry.campaign.status === "active").length;

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Messages that reach your customers' lock screens: automations that run on their own, and one-off broadcasts."
        actions={
          <LinkButton href="/dashboard/campaigns/new" variant="brand">
            <Plus aria-hidden="true" />
            New broadcast
          </LinkButton>
        }
      />

      {notice === "cancelled" ? <FormMessage tone="success">Broadcast cancelled. Nothing was sent.</FormMessage> : null}

      <Card>
        <CardBody className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <ShieldCheck className="size-4 text-good" aria-hidden="true" />
            Limits that protect your customers
          </p>
          <ul className="flex flex-1 flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
            <li>
              At most <strong className="font-semibold">{settings.marketingCapPerWeek}</strong> promotions per customer per week
            </li>
            <li>
              Quiet from <strong className="font-semibold">{hour(settings.quietHoursStart)}</strong> to{" "}
              <strong className="font-semibold">{hour(settings.quietHoursEnd)}</strong>
            </li>
            <li>One message at a time, highest priority first</li>
            <li>Stamp and reward updates never count toward the limit</li>
          </ul>
          <Link href="/dashboard/settings" className="text-[13px] font-medium text-ink-2 hover:underline">
            Change in Settings
          </Link>
        </CardBody>
      </Card>

      <section aria-labelledby="automations-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="automations-heading" className="text-lg font-semibold text-ink">
              Automations
            </h2>
            <p className="text-[13px] text-muted">
              {activeCount} of {automations.length} switched on. Each one sends to a customer at most once per trigger.
            </p>
          </div>
        </div>

        {enable ? <ScrollIntoView targetId={`automation-${enable}`} /> : null}

        {automations.map((entry) => {
          const { campaign } = entry;
          const template = findTemplate(campaign.templateKey);
          const highlighted = enable !== null && campaign.templateKey === enable;
          const active = campaign.status === "active";
          const total = entry.sent + entry.holdout;
          return (
            <Card
              key={campaign.id}
              as="article"
              className={cn("scroll-mt-6", highlighted && "border-brand ring-2 ring-brand/30")}
            >
              <div id={`automation-${campaign.templateKey ?? campaign.id}`} className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                  <div className="pt-0.5">
                    <AutomationSwitch campaignId={campaign.id} active={active} name={campaign.name} />
                  </div>
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-ink">{campaign.name}</h3>
                      <CampaignStatusBadge campaign={campaign} />
                      <KindBadge campaign={campaign} />
                      {campaign.variants.length > 1 ? <Badge tone="info">A/B test</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-[13px] text-muted">
                      {triggerLabel(campaign)}
                      {campaign.offerTemplate ? ` · Offer: ${campaign.offerTemplate.title}` : ""}
                      {template ? ` · ${template.description}` : ""}
                    </p>
                    <p className="mt-2 rounded-xl bg-canvas px-3 py-2 text-sm text-ink-2">
                      {campaign.variants[0]?.body ?? "No message yet"}
                    </p>
                  </div>
                  <LinkButton href={`/dashboard/campaigns/${campaign.id}`} variant="secondary" size="sm">
                    Edit and results
                    <ArrowRight aria-hidden="true" />
                  </LinkButton>
                </div>

                {campaign.pausedReason ? (
                  <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad-soft px-3 py-2 text-[13px] text-bad">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    {campaign.pausedReason} Review the wording, then switch it back on.
                  </p>
                ) : null}

                {highlighted && !active ? (
                  <form action={toggleAutomationAction} className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft px-3 py-2.5">
                    <input type="hidden" name="campaignId" value={campaign.id} />
                    <input type="hidden" name="active" value="true" />
                    <p className="flex-1 basis-56 text-[13px] text-ink-2">
                      This is the automation suggested for you. It starts with the next scheduled run and stays inside
                      the limits above.
                    </p>
                    <SubmitButton variant="brand" size="sm" pendingLabel="Turning on…">
                      Turn on {campaign.name}
                    </SubmitButton>
                  </form>
                ) : null}

                <AutomationResults entry={entry} total={total} />
              </div>
            </Card>
          );
        })}

        <Card>
          <CardBody className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2">
              <MapPin className="size-[18px]" aria-hidden="true" />
            </span>
            <div className="text-[13px] text-ink-2">
              <p className="text-sm font-medium text-ink">Nearby alerts</p>
              <p className="mt-0.5">
                A wallet card can&apos;t tell us where a customer is, so &quot;you&apos;re close by&quot; alerts come
                from the Loop app on their phone. Customers who turn them on get an alert near your shop when they have
                a reward waiting, are 1–2 stamps away, or you have a live offer. At most one a day per shop, never
                during quiet hours, and their location never leaves the phone.
              </p>
            </div>
          </CardBody>
        </Card>
      </section>

      <section aria-labelledby="broadcasts-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="broadcasts-heading" className="text-lg font-semibold text-ink">
            Broadcasts
          </h2>
          <p className="text-[13px] text-muted">One-off messages to a group, sent now or scheduled.</p>
        </div>
        <Card>
          {broadcasts.length === 0 ? (
            <EmptyState
              icon={<Megaphone aria-hidden="true" />}
              title="No broadcasts yet"
              description="Announce a new menu item or a slow-day special to everyone, or to one segment."
              action={
                <LinkButton href="/dashboard/campaigns/new" variant="secondary">
                  Write your first broadcast
                </LinkButton>
              }
            />
          ) : (
            <>
              <CardHeader title="Recent broadcasts" description="Came back = visited within the conversion window after the message" />
              <div className="overflow-x-auto pt-3">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-[13px] text-muted">
                    <tr className="border-b border-line">
                      <th scope="col" className="px-5 py-2.5 font-medium">
                        Broadcast
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2.5 font-medium">
                        Audience
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">
                        Sent
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">
                        Came back
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">
                        Lift vs holdout
                      </th>
                      <th scope="col" className="px-5 py-2.5 text-right font-medium">
                        Extra revenue
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {broadcasts.map((entry) => (
                      <tr key={entry.campaign.id} className="hover:bg-canvas">
                        <td className="px-5 py-2.5">
                          <Link href={`/dashboard/campaigns/${entry.campaign.id}`} className="font-medium text-ink hover:underline">
                            {entry.campaign.name}
                          </Link>
                          <p className="max-w-xs truncate text-xs text-muted">{entry.campaign.variants[0]?.body}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <CampaignStatusBadge campaign={entry.campaign} />
                          <p className="mt-0.5 flex items-center gap-1 text-xs whitespace-nowrap text-muted">
                            {entry.campaign.status === "scheduled" && entry.campaign.scheduledFor ? (
                              <>
                                <Clock className="size-3" aria-hidden="true" />
                                {formatDateTime(entry.campaign.scheduledFor, business.timezone)}
                              </>
                            ) : entry.campaign.sentAt ? (
                              formatDateTime(entry.campaign.sentAt, business.timezone)
                            ) : null}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-ink-2">{SEGMENT_LABELS[entry.campaign.audience.segment]}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(entry.sent)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {entry.sent > 0 ? formatPercent(entry.lift.treatedRate, 0) : "–"}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {entry.lift.liftPoints === null || entry.sent === 0 ? (
                            <span className="text-muted">–</span>
                          ) : (
                            <span className="inline-flex flex-col items-end gap-0.5">
                              <span className="font-medium tabular-nums text-ink">{formatPoints(entry.lift.liftPoints)}</span>
                              <ConfidenceBadge confidence={entry.lift.confidence} />
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums">
                          {entry.incrementalRevenueCents === null || entry.sent === 0
                            ? "–"
                            : formatMoney(entry.incrementalRevenueCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </section>
    </>
  );
}

function AutomationResults({ entry, total }: { entry: CampaignStats; total: number }) {
  if (total === 0 && entry.queued === 0) {
    return (
      <p className="text-[13px] text-muted">
        {entry.campaign.status === "active" ? "On, but nothing has triggered it yet." : "Nothing sent yet."}
      </p>
    );
  }
  const marketing = entry.campaign.messageKind === "marketing";
  if (entry.sent === 0 && entry.holdout === 0) {
    return (
      <p className="border-t border-line pt-3 text-[13px] text-muted">
        {entry.queued} {entry.queued === 1 ? "message is" : "messages are"} waiting for quiet hours to end. Results
        appear once they go out.
      </p>
    );
  }
  const holdoutNote =
    entry.lift.holdoutRate !== null
      ? `Holdout: ${formatPercent(entry.lift.holdoutRate, 0)} of ${formatNumber(entry.holdout)}`
      : entry.campaign.holdoutPercent > 0
        ? "Nobody has landed in the holdout group yet"
        : "No holdout group, so lift isn't measured";
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3 border-t border-line pt-3">
      <Result label="Sent" value={formatNumber(entry.sent)} note={entry.queued > 0 ? `${entry.queued} waiting for quiet hours to end` : undefined} />
      {marketing ? (
        <>
          <Result
            label="Came back"
            value={entry.sent > 0 ? formatPercent(entry.lift.treatedRate, 0) : "–"}
            note={`${formatNumber(entry.converted)} of ${formatNumber(entry.sent)}`}
          />
          <Result
            label="Lift vs holdout"
            value={entry.lift.liftPoints === null ? "Not measured yet" : formatPoints(entry.lift.liftPoints)}
            note={holdoutNote}
            badge={entry.lift.liftPoints === null ? null : <ConfidenceBadge confidence={entry.lift.confidence} />}
          />
          <Result
            label="Extra revenue"
            value={entry.incrementalRevenueCents === null ? "–" : formatMoney(entry.incrementalRevenueCents)}
            note={entry.offerCostCents > 0 ? `Offers cost about ${formatMoney(entry.offerCostCents)}` : "Beyond what the holdout predicts"}
          />
          {entry.removals > 0 ? (
            <Result label="Cards removed" value={formatNumber(entry.removals)} note="Within 48 hours of the message" />
          ) : null}
        </>
      ) : (
        <Result label="Kind" value="Card update" note="Answers something the customer did, so it has no holdout" />
      )}
    </dl>
  );
}

function Result({ label, value, note, badge }: { label: string; value: string; note?: string; badge?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        {value}
        {badge}
      </dd>
      {note ? <dd className="text-xs text-muted">{note}</dd> : null}
    </div>
  );
}
