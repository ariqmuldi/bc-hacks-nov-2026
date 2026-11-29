import { ArrowRight, Gift, Megaphone, Plus, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusiness } from "@/lib/auth/dal";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db/client";
import { SEGMENTS } from "@/lib/db/json-types";
import type { Segment } from "@/lib/db/json-types";
import type { Business, Program } from "@/lib/db/schema";
import { CAMPAIGN_TEMPLATES, findTemplate } from "@/lib/domain/campaign-templates";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { MESSAGE_HARD_LIMIT, rewardInSentence, toFriendlyTags } from "@/lib/domain/message-text";
import { campaignGroup, nextWindowStart, perkGroup } from "@/lib/domain/promotions";
import type { PromotionGroup } from "@/lib/domain/promotions";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { campaignStats } from "@/lib/services/analytics";
import type { CampaignStats } from "@/lib/services/analytics";
import { estimateAllAudiences } from "@/lib/services/campaigns";
import { listBusinessOffers } from "@/lib/services/offers";
import type { OfferRow } from "@/lib/services/offers";
import { formatClock, formatDateTime, formatWeekday, zonedParts } from "@/lib/time";
import { AutomationSwitch, ScrollIntoView } from "./_components/automation-switch";
import { CampaignStatusBadge, ConfidenceBadge, formatPoints, triggerLabel } from "./_components/campaign-bits";
import { PromotionBuilder } from "./_components/promotion-builder";
import {
  cancelBroadcastAction,
  deleteOfferAction,
  endOfferAction,
  endPromotionAction,
  toggleAutomationAction,
} from "./actions";

export const metadata: Metadata = { title: "Promotions" };

export default function PromotionsPage(props: PageProps<"/dashboard/promotions">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Promotions searchParams={props.searchParams} />
    </Suspense>
  );
}

type Entry =
  | { type: "campaign"; id: string; group: PromotionGroup; sortAt: number; stats: CampaignStats }
  | { type: "perk"; id: string; group: PromotionGroup; sortAt: number; row: OfferRow };

const PAST_LIMIT = 25;
const UPCOMING_LIMIT = 10;

const NOTICES: Record<string, string> = {
  started: "Your promotion is on. It goes out on its own whenever it's due, within your limits.",
  perk: "Your perk is set up. Members get it at the tap while it runs.",
  cancelled: "Cancelled. Nothing was sent.",
};

const pad = (value: number) => String(value).padStart(2, "0");
const hour = (value: number) => formatClock(`${pad(value)}:00`);

function templateOrder(key: string | null): number {
  const index = CAMPAIGN_TEMPLATES.findIndex((template) => template.key === key);
  return index < 0 ? CAMPAIGN_TEMPLATES.length : index;
}

async function Promotions({ searchParams }: Pick<PageProps<"/dashboard/promotions">, "searchParams">) {
  const { business, program } = await requireBusiness();
  const params = await searchParams;
  const adding = params.add === "1";
  const enable = typeof params.enable === "string" ? params.enable : null;
  const focus = typeof params.focus === "string" ? params.focus : null;
  const notice = typeof params.notice === "string" ? NOTICES[params.notice] : undefined;
  const db = await getDb();
  const now = new Date();
  const [stats, perks] = await Promise.all([campaignStats(db, business, program), listBusinessOffers(db, business.id, now)]);

  const entries: Entry[] = [
    ...stats.map((entry) => ({
      type: "campaign" as const,
      id: entry.campaign.id,
      group: campaignGroup(entry.campaign, now),
      sortAt: (entry.campaign.sentAt ?? entry.campaign.scheduledFor ?? entry.campaign.updatedAt).getTime(),
      stats: entry,
    })),
    ...perks.map((row) => ({
      type: "perk" as const,
      id: row.offer.id,
      group: perkGroup(row.status),
      sortAt: (row.offer.endsAt ?? row.offer.startsAt).getTime(),
      row,
    })),
  ];
  const inGroup = (...groups: PromotionGroup[]) => entries.filter((entry) => groups.includes(entry.group));
  const active = inGroup("running", "measuring").sort((a, b) => b.sortAt - a.sortAt);
  const upcoming = upcomingItems(entries, now, business.timezone);
  const off = inGroup("off", "draft").sort((a, b) => {
    const key = (entry: Entry) => (entry.type === "campaign" ? templateOrder(entry.stats.campaign.templateKey) : 99);
    return key(a) - key(b);
  });
  const cardUpdates = inGroup("card_update").sort((a, b) =>
    a.type === "campaign" && b.type === "campaign" ? templateOrder(a.stats.campaign.templateKey) - templateOrder(b.stats.campaign.templateKey) : 0,
  );
  const past = inGroup("past").sort((a, b) => b.sortAt - a.sortAt);
  const settings = business.settings;
  const rowProps = { timeZone: business.timezone, enable, focus };

  return (
    <>
      <PageHeader
        title="Promotions"
        description="Everything that brings customers back: messages on their lock screen, and perks at the tap."
        actions={
          adding ? null : (
            <LinkButton href="/dashboard/promotions?add=1#add" variant="brand">
              <Plus aria-hidden="true" />
              Add promotion
            </LinkButton>
          )
        }
      />

      {notice ? <FormMessage tone="success">{notice}</FormMessage> : null}
      {enable ? <ScrollIntoView targetId={`promotion-${enable}`} /> : focus ? <ScrollIntoView targetId={`promotion-${focus}`} /> : null}

      {adding ? (
        <section id="add" aria-labelledby="add-heading" className="flex scroll-mt-6 flex-col gap-3">
          <h2 id="add-heading" className="text-lg font-semibold text-ink">
            Add a promotion
          </h2>
          <BuilderLoader business={business} program={program} params={params} now={now} />
        </section>
      ) : null}

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2">
        <ShieldCheck className="size-4 text-good" aria-hidden="true" />
        At most <strong className="font-semibold">{settings.marketingCapPerWeek}</strong> promotions per customer a week,
        never from <strong className="font-semibold">{hour(settings.quietHoursStart)}</strong> to{" "}
        <strong className="font-semibold">{hour(settings.quietHoursEnd)}</strong>, one at a time.
        <Link href="/dashboard/settings" className="font-medium underline underline-offset-2">
          Change limits
        </Link>
      </p>

      <Section
        id="upcoming-heading"
        title="Upcoming"
        description="What goes out next, soonest first. Promotions set off by something a customer does can't be predicted, so they aren't listed here."
      >
        {upcoming.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-muted">
            Nothing scheduled. Add a one-off message for a set time, a weekly slot, or a perk that starts later.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {upcoming.slice(0, UPCOMING_LIMIT).map((item) => (
              <UpcomingRow key={item.key} item={item} timeZone={business.timezone} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        id="promotions-heading"
        title="Your promotions"
        description={`${active.length} running, ${off.length} switched off. Running ones come first.`}
      >
        {active.length + off.length === 0 ? (
          <EmptyState
            icon={<Megaphone aria-hidden="true" />}
            title="No promotions yet"
            description="Add your own: a one-off message, a weekly slot, or a perk for everyone."
            action={
              adding ? null : (
                <LinkButton href="/dashboard/promotions?add=1#add" variant="secondary">
                  Add promotion
                </LinkButton>
              )
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {[...active, ...off].map((entry) => (
              <PromotionRow key={entry.id} entry={entry} {...rowProps} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        id="updates-heading"
        title="Card updates"
        description="Answers to what a customer just did. They're not promotions, so they never count toward the weekly limit. Switching one off brings back the default wording."
      >
        <ul className="divide-y divide-line">
          {cardUpdates.map((entry) => (
            <PromotionRow key={entry.id} entry={entry} {...rowProps} />
          ))}
        </ul>
      </Section>

      {past.length > 0 ? (
        <details className="group rounded-2xl border border-line bg-surface shadow-card">
          <summary className="flex cursor-pointer items-center justify-between gap-3 px-5 py-4 text-[15px] font-semibold text-ink">
            Past promotions
            <span className="text-[13px] font-normal text-muted">
              {past.length > PAST_LIMIT ? `Latest ${PAST_LIMIT} of ${past.length}` : past.length}
            </span>
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {past.slice(0, PAST_LIMIT).map((entry) => (
              <PromotionRow key={entry.id} entry={entry} {...rowProps} />
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="text-lg font-semibold text-ink">
          {title}
        </h2>
        <p className="text-[13px] text-muted">{description}</p>
      </div>
      <Card>{children}</Card>
    </section>
  );
}

// --- Upcoming ---------------------------------------------------------------------------------------

type Upcoming = {
  key: string;
  at: Date;
  /** A weekly window that is open right now. */
  running: boolean;
  title: string;
  kind: string;
  detail: string;
  href: string | null;
  cancel: { action: (formData: FormData) => Promise<void>; field: "campaignId" | "offerId"; id: string } | null;
};

/** Scheduled one-offs, perks that haven't started, and the next run of each weekly promotion that's on. */
function upcomingItems(entries: Entry[], now: Date, timeZone: string): Upcoming[] {
  const items: Upcoming[] = [];
  for (const entry of entries) {
    if (entry.type === "perk") {
      if (entry.group !== "scheduled") continue;
      const { offer } = entry.row;
      items.push({
        key: offer.id,
        at: offer.startsAt,
        running: false,
        title: offer.title,
        kind: "Perk starts",
        detail: offer.description,
        href: null,
        cancel: { action: deleteOfferAction, field: "offerId", id: offer.id },
      });
      continue;
    }
    const { campaign } = entry.stats;
    const body = campaign.variants[0] ? toFriendlyTags(campaign.variants[0].body) : "";
    if (campaign.kind === "broadcast" && campaign.status === "scheduled" && campaign.scheduledFor) {
      items.push({
        key: campaign.id,
        at: campaign.scheduledFor,
        running: false,
        title: campaign.name,
        kind: `Once · ${SEGMENT_LABELS[campaign.audience.segment]}`,
        detail: body,
        href: `/dashboard/promotions/${campaign.id}`,
        cancel: { action: cancelBroadcastAction, field: "campaignId", id: campaign.id },
      });
    } else if (campaign.kind === "automation" && campaign.status === "active" && campaign.trigger.type === "time_window") {
      const next = nextWindowStart(campaign.trigger, now, timeZone);
      if (!next) continue;
      items.push({
        key: campaign.id,
        at: next.at,
        running: next.running,
        title: campaign.name,
        kind: `Every week · ${triggerLabel(campaign)} · ${SEGMENT_LABELS[campaign.audience.segment]}`,
        detail: body,
        href: `/dashboard/promotions/${campaign.id}`,
        cancel: null,
      });
    }
  }
  return items.sort((a, b) => a.at.getTime() - b.at.getTime());
}

function UpcomingRow({ item, timeZone }: { item: Upcoming; timeZone: string }) {
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3.5">
      <div className="w-32 shrink-0 pt-0.5">
        {item.running ? (
          <Badge tone="good">Running now</Badge>
        ) : (
          <>
            <p className="text-sm font-semibold text-ink">{formatWeekday(item.at, timeZone)}</p>
            <p className="text-[13px] text-muted">{formatDateTime(item.at, timeZone)}</p>
          </>
        )}
      </div>
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[15px] font-medium text-ink">{item.title}</p>
        <p className="text-[13px] text-muted">{item.kind}</p>
        {item.detail ? <p className="mt-1 line-clamp-1 text-sm text-ink-2">{item.detail}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {item.href ? (
          <LinkButton href={item.href} variant="secondary" size="sm">
            Edit
            <ArrowRight aria-hidden="true" />
          </LinkButton>
        ) : null}
        {item.cancel ? (
          <form action={item.cancel.action}>
            <input type="hidden" name={item.cancel.field} value={item.cancel.id} />
            <SubmitButton variant="ghost" size="sm" pendingLabel="Cancelling…">
              Cancel
            </SubmitButton>
          </form>
        ) : null}
      </div>
    </li>
  );
}

// --- One promotion ---------------------------------------------------------------------------------

type RowProps = { entry: Entry; timeZone: string; enable: string | null; focus: string | null };

function PromotionRow(props: RowProps) {
  return props.entry.type === "campaign" ? <CampaignRow {...props} stats={props.entry.stats} /> : <PerkRow {...props} row={props.entry.row} />;
}

function KindLabel({ children }: { children: ReactNode }) {
  return <Badge tone="neutral">{children}</Badge>;
}

function CampaignRow({ stats, entry, timeZone, enable, focus }: RowProps & { stats: CampaignStats }) {
  const { campaign } = stats;
  const template = findTemplate(campaign.templateKey);
  const isAutomation = campaign.kind === "automation";
  const highlighted = (enable !== null && campaign.templateKey === enable) || focus === campaign.id;
  const on = campaign.status === "active";
  const isCustom = isAutomation && campaign.templateKey === null;
  const marketing = campaign.messageKind === "marketing";

  let when: string;
  if (!isAutomation) {
    when =
      campaign.status === "scheduled" && campaign.scheduledFor
        ? `Sends ${formatDateTime(campaign.scheduledFor, timeZone)}`
        : campaign.sentAt
          ? `Sent ${formatDateTime(campaign.sentAt, timeZone)}`
          : campaign.status === "draft"
            ? "Draft, not sent"
            : "Cancelled";
  } else {
    when = triggerLabel(campaign);
  }
  const showAudience = !isAutomation || campaign.trigger.type === "time_window";

  return (
    <li
      id={`promotion-${campaign.templateKey ?? campaign.id}`}
      className={cn("flex scroll-mt-6 flex-col gap-3 px-5 py-4", highlighted && "bg-brand-soft")}
    >
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        {isAutomation && entry.group !== "past" ? (
          <div className="pt-0.5">
            <AutomationSwitch campaignId={campaign.id} active={on} name={campaign.name} />
          </div>
        ) : null}
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] font-semibold text-ink">{campaign.name}</h3>
            {entry.group === "measuring" ? <Badge tone="info">Measuring results</Badge> : <CampaignStatusBadge campaign={campaign} />}
            <KindLabel>
              {!isAutomation ? "Once" : campaign.trigger.type === "time_window" ? "Every week" : marketing ? "Automatic" : "Card update"}
            </KindLabel>
            {template && marketing ? <Badge tone="neutral">Starter</Badge> : null}
            {campaign.variants.length > 1 ? <Badge tone="info">A/B test</Badge> : null}
          </div>
          <p className="mt-0.5 text-[13px] text-muted">
            {when}
            {showAudience ? ` · ${SEGMENT_LABELS[campaign.audience.segment]}` : ""}
            {campaign.offerTemplate ? ` · Perk: ${campaign.offerTemplate.title}` : ""}
          </p>
          <p className="mt-1.5 line-clamp-2 text-sm text-ink-2">“{campaign.variants[0] ? toFriendlyTags(campaign.variants[0].body) : "No message yet"}”</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton href={`/dashboard/promotions/${campaign.id}`} variant="secondary" size="sm">
            {campaign.status === "draft" || campaign.status === "scheduled" ? "Edit" : "Results and edit"}
            <ArrowRight aria-hidden="true" />
          </LinkButton>
          {campaign.status === "scheduled" ? (
            <form action={cancelBroadcastAction}>
              <input type="hidden" name="campaignId" value={campaign.id} />
              <SubmitButton variant="ghost" size="sm" pendingLabel="Cancelling…">
                Cancel
              </SubmitButton>
            </form>
          ) : null}
          {isCustom && entry.group !== "past" ? (
            <form action={endPromotionAction}>
              <input type="hidden" name="campaignId" value={campaign.id} />
              <SubmitButton variant="ghost" size="sm" pendingLabel="Ending…">
                End
              </SubmitButton>
            </form>
          ) : null}
        </div>
      </div>

      {campaign.pausedReason ? (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad/25 bg-bad-soft px-3 py-2 text-[13px] text-bad">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {campaign.pausedReason} Review the wording, then switch it back on.
        </p>
      ) : null}

      {highlighted && isAutomation && !on && enable !== null ? (
        <form action={toggleAutomationAction} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface px-3 py-2.5">
          <input type="hidden" name="campaignId" value={campaign.id} />
          <input type="hidden" name="active" value="true" />
          <p className="flex-1 basis-56 text-[13px] text-ink-2">
            This is the promotion suggested for you. It starts with the next run and stays inside your limits.
          </p>
          <SubmitButton variant="brand" size="sm" pendingLabel="Turning on…">
            Turn on {campaign.name}
          </SubmitButton>
        </form>
      ) : null}

      <ResultsLine stats={stats} />
    </li>
  );
}

function ResultsLine({ stats }: { stats: CampaignStats }) {
  const { campaign } = stats;
  if (stats.sent === 0 && stats.holdout === 0) {
    if (stats.queued > 0) {
      return <p className="text-[13px] text-muted">{formatNumber(stats.queued)} waiting for quiet hours to end.</p>;
    }
    return null;
  }
  if (campaign.messageKind !== "marketing") {
    return <p className="text-[13px] text-muted">Sent {formatNumber(stats.sent)} times.</p>;
  }
  return (
    <dl className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px]">
      <Stat label="Sent" value={formatNumber(stats.sent)} />
      <Stat label="Came back" value={stats.sent > 0 ? formatPercent(stats.lift.treatedRate, 0) : "–"} />
      <div className="flex items-center gap-1.5">
        <dt className="text-muted">Lift</dt>
        <dd className="font-medium text-ink tabular-nums">
          {stats.lift.liftPoints === null ? "not measured yet" : formatPoints(stats.lift.liftPoints)}
        </dd>
        {stats.lift.liftPoints === null ? null : (
          <dd>
            <ConfidenceBadge confidence={stats.lift.confidence} />
          </dd>
        )}
      </div>
      {stats.incrementalRevenueCents !== null ? <Stat label="Extra revenue" value={formatMoney(stats.incrementalRevenueCents)} /> : null}
    </dl>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium text-ink tabular-nums">{value}</dd>
    </div>
  );
}

function PerkRow({ row, entry, timeZone, focus }: RowProps & { row: OfferRow }) {
  const { offer, status, used } = row;
  const detail =
    offer.kind === "bonus_stamps"
      ? `+${offer.value} ${offer.value === 1 ? "stamp" : "stamps"}`
      : offer.kind === "percent_off"
        ? `${offer.value}% off`
        : OFFER_KIND_LABELS[offer.kind];
  return (
    <li id={`promotion-${offer.id}`} className={cn("flex scroll-mt-6 flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4", focus === offer.id && "bg-brand-soft")}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2">
        <Gift className="size-[18px]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-72">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[15px] font-semibold text-ink">{offer.title}</h3>
          <Badge tone={status === "active" ? "good" : status === "scheduled" ? "info" : "neutral"}>
            {status === "active" ? "On" : status === "scheduled" ? "Scheduled" : "Ended"}
          </Badge>
          <KindLabel>Perk for everyone</KindLabel>
          <Badge tone="neutral">{detail}</Badge>
        </div>
        <p className="mt-0.5 text-[13px] text-muted">
          {status === "scheduled" ? "Starts" : "Started"} {formatDateTime(offer.startsAt, timeZone)}
          {offer.endsAt ? ` · ${status === "ended" ? "ended" : "ends"} ${formatDateTime(offer.endsAt, timeZone)}` : " · no end date"} ·{" "}
          {offer.limitPerCard} per customer
        </p>
        <p className="mt-1.5 text-sm text-ink-2">{offer.description}</p>
        <p className="mt-1.5 text-[13px] text-muted">
          Used {formatNumber(used)} {used === 1 ? "time" : "times"}. Nobody is told about a perk unless you announce it.
        </p>
      </div>
      {entry.group !== "past" ? (
        <div className="flex flex-wrap items-center gap-2">
          <form action={endOfferAction}>
            <input type="hidden" name="offerId" value={offer.id} />
            <SubmitButton variant="secondary" size="sm" pendingLabel="Ending…">
              End now
            </SubmitButton>
          </form>
          {used === 0 ? (
            <form action={deleteOfferAction}>
              <input type="hidden" name="offerId" value={offer.id} />
              <SubmitButton variant="ghost" size="sm" pendingLabel="Deleting…">
                Delete
              </SubmitButton>
            </form>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

// --- Builder -----------------------------------------------------------------------------------------

async function BuilderLoader({
  business,
  program,
  params,
  now,
}: {
  business: Business;
  program: Program;
  params: Record<string, string | string[] | undefined>;
  now: Date;
}) {
  const db = await getDb();
  const estimates = await estimateAllAudiences(db, business, program, now);
  const requested = SEGMENTS.find((segment) => segment === params.segment);
  const segment: Segment = requested && requested !== "removed" ? requested : "all";
  const body = typeof params.body === "string" ? params.body.slice(0, MESSAGE_HARD_LIMIT) : "";
  const local = zonedParts(now, business.timezone);
  const soon = zonedParts(new Date(now.getTime() + 5 * 60_000), business.timezone);
  const settings = business.settings;
  const asLocal = (parts: typeof local) => `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;

  return (
    <PromotionBuilder
      businessName={business.name}
      vars={{
        business: business.name,
        firstName: "Sam",
        stamps: Math.max(1, program.stampsRequired - 1),
        required: program.stampsRequired,
        reward: rewardInSentence(program.rewardTitle),
        expiryDate: "Sunday",
      }}
      estimates={estimates}
      defaults={{ segment, body, holdoutPercent: settings.holdoutPercent }}
      capPerWeek={settings.marketingCapPerWeek}
      quietHours={`${hour(settings.quietHoursStart)} to ${hour(settings.quietHoursEnd)}`}
      timeZoneLabel={`${business.timezone.split("/").pop()?.replace(/_/g, " ") ?? business.timezone} time`}
      minSchedule={asLocal(soon)}
      nowLocal={asLocal(local)}
    />
  );
}
