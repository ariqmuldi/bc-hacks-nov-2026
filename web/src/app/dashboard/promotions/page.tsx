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
import { CAMPAIGN_TEMPLATES } from "@/lib/domain/campaign-templates";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { MESSAGE_HARD_LIMIT, rewardInSentence } from "@/lib/domain/message-text";
import { campaignGroup, nextWindowStart, perkGroup } from "@/lib/domain/promotions";
import type { PromotionGroup } from "@/lib/domain/promotions";
import { campaignStats } from "@/lib/services/analytics";
import type { CampaignStats } from "@/lib/services/analytics";
import { estimateAllAudiences } from "@/lib/services/campaigns";
import { listBusinessOffers } from "@/lib/services/offers";
import type { OfferRow } from "@/lib/services/offers";
import { formatClock, formatDateTime, formatWeekday, zonedParts } from "@/lib/time";
import { AutomationSwitch, ScrollIntoView } from "./_components/automation-switch";
import { CampaignStatusBadge, triggerLabel } from "./_components/campaign-bits";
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

const PAST_LIMIT = 15;
const UPCOMING_LIMIT = 10;

const NOTICES: Record<string, string> = {
  started: "Promotion is on.",
  perk: "Perk is set up.",
  cancelled: "Cancelled. Nothing was sent.",
};

const pad = (value: number) => String(value).padStart(2, "0");
const hour = (value: number) => formatClock(`${pad(value)}:00`);

/** Your own promotions first (newest first), then starters in template order. */
function listOrder(entry: Entry): number {
  if (entry.type === "campaign" && entry.stats.campaign.templateKey !== null) {
    return 1e15 + templateOrder(entry.stats.campaign.templateKey);
  }
  const created = entry.type === "campaign" ? entry.stats.campaign.createdAt : entry.row.offer.createdAt;
  return -created.getTime();
}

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
  // One fixed order, so switching a promotion on or off never moves its row: your own promotions
  // newest first, then the starters in their usual order.
  const listed = inGroup("running", "measuring", "off", "draft").sort((a, b) => listOrder(a) - listOrder(b));
  const onCount = inGroup("running", "measuring").length;
  const upcoming = upcomingItems(entries, now, business.timezone);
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
        Max <strong className="font-semibold">{settings.marketingCapPerWeek}</strong> a week per customer · quiet{" "}
        {hour(settings.quietHoursStart)}–{hour(settings.quietHoursEnd)}
        <Link href="/dashboard/settings" className="font-medium underline underline-offset-2">
          Change limits
        </Link>
      </p>

      <Section id="upcoming-heading" title="Upcoming">
        {upcoming.length === 0 ? (
          <p className="px-5 py-4 text-[13px] text-muted">Nothing scheduled.</p>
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
        description={`${onCount} on · ${listed.length - onCount} off`}
      >
        {listed.length === 0 ? (
          <EmptyState
            icon={<Megaphone aria-hidden="true" />}
            title="No promotions yet"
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
            {listed.map((entry) => (
              <PromotionRow key={entry.id} entry={entry} {...rowProps} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        id="updates-heading"
        title="Card updates"
        description="Don't count toward the weekly limit."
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

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="text-lg font-semibold text-ink">
          {title}
        </h2>
        {description ? <p className="text-[13px] text-muted">{description}</p> : null}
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
        href: null,
        cancel: { action: deleteOfferAction, field: "offerId", id: offer.id },
      });
      continue;
    }
    const { campaign } = entry.stats;
    if (campaign.kind === "broadcast" && campaign.status === "scheduled" && campaign.scheduledFor) {
      items.push({
        key: campaign.id,
        at: campaign.scheduledFor,
        running: false,
        title: campaign.name,
        kind: `Once · ${SEGMENT_LABELS[campaign.audience.segment]}`,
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
  const showAudience = !isAutomation || campaign.trigger.type === "time_window" || campaign.trigger.type === "nearby";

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
            {entry.group === "measuring" ? (
              <Badge tone="info">Measuring results</Badge>
            ) : isAutomation && entry.group !== "past" && !campaign.pausedReason ? null : (
              <CampaignStatusBadge campaign={campaign} />
            )}
            <KindLabel>
              {!isAutomation
                ? "Once"
                : campaign.trigger.type === "time_window"
                  ? "Every week"
                  : campaign.trigger.type === "nearby"
                    ? "Near a spot"
                    : marketing
                      ? "Automatic"
                      : "Card update"}
            </KindLabel>
            {campaign.variants.length > 1 ? <Badge tone="info">A/B test</Badge> : null}
          </div>
          <p className="mt-0.5 text-[13px] text-muted">
            {when}
            {showAudience ? ` · ${SEGMENT_LABELS[campaign.audience.segment]}` : ""}
            {campaign.offerTemplate ? ` · Perk: ${campaign.offerTemplate.title}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton href={`/dashboard/promotions/${campaign.id}`} variant="secondary" size="sm">
            {campaign.status === "draft" || campaign.status === "scheduled" ? "Edit" : "Details"}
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
          {campaign.pausedReason}
        </p>
      ) : null}

      {highlighted && isAutomation && !on && enable !== null ? (
        <form action={toggleAutomationAction} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface px-3 py-2.5">
          <input type="hidden" name="campaignId" value={campaign.id} />
          <input type="hidden" name="active" value="true" />
          <p className="flex-1 basis-56 text-[13px] text-ink-2">Suggested for you.</p>
          <SubmitButton variant="brand" size="sm" pendingLabel="Turning on…">
            Turn on {campaign.name}
          </SubmitButton>
        </form>
      ) : null}

    </li>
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
      timeZoneLabel={`${business.timezone.split("/").pop()?.replace(/_/g, " ") ?? business.timezone} time`}
      minSchedule={asLocal(soon)}
      nowLocal={asLocal(local)}
      shop={
        business.latitude !== null && business.longitude !== null
          ? { latitude: business.latitude, longitude: business.longitude }
          : null
      }
    />
  );
}
