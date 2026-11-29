import { ArrowLeft, BellOff, Cake, CalendarClock, Mail, Phone, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { Badge, Card, CardBody, CardHeader, PageSkeleton } from "@/components/ui/card";
import type { BadgeTone } from "@/components/ui/card";
import { MoreMenu } from "@/components/ui/more-menu";
import { WalletCard } from "@/components/wallet-card";
import { requireBusiness } from "@/lib/auth/dal";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db/client";
import type { Message, Reward } from "@/lib/db/schema";
import { describeEvent } from "@/lib/domain/event-text";
import type { EventTone } from "@/lib/domain/event-text";
import { atRiskAfterDays } from "@/lib/domain/lifecycle";
import { formatMoney, formatNumber } from "@/lib/format";
import { campaignNames, skipReasonLabel } from "@/lib/services/campaigns";
import { getCustomerProfile } from "@/lib/services/customers";
import { formatDateTime, formatRelative, formatShortDate } from "@/lib/time";
import { LifecycleBadge, SOURCE_NAMES, SegmentBadge, customerName } from "../_components/customer-bits";
import {
  AdjustStampsDialog,
  BlockDialog,
  GrantRewardDialog,
  MessageDialog,
  NotesForm,
  VoidRewardDialog,
} from "./_components/profile-actions";

export const metadata: Metadata = { title: "Customer" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const DOT_TONES: Record<EventTone, string> = {
  good: "bg-good",
  brand: "bg-brand",
  info: "bg-series-1",
  warn: "bg-warn",
  bad: "bg-bad",
  neutral: "bg-faint",
};

export default function CustomerPage(props: PageProps<"/dashboard/customers/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile params={props.params} />
    </Suspense>
  );
}

function rewardStatus(reward: Reward, now: Date, timeZone: string): { label: string; tone: BadgeTone; ready: boolean } {
  if (reward.voidedAt) return { label: `Voided ${formatShortDate(reward.voidedAt, timeZone)}`, tone: "bad", ready: false };
  if (reward.redeemedAt) {
    return { label: `Redeemed ${formatShortDate(reward.redeemedAt, timeZone)}`, tone: "neutral", ready: false };
  }
  if (reward.expiresAt && reward.expiresAt <= now) {
    return { label: `Expired ${formatShortDate(reward.expiresAt, timeZone)}`, tone: "warn", ready: false };
  }
  return { label: "Ready to use", tone: "good", ready: true };
}

function messageStatus(message: Message, now: Date, timeZone: string): { label: string; tone: BadgeTone; note: string | null } {
  switch (message.status) {
    case "sent":
      return {
        label: "Sent",
        tone: "good",
        note: message.convertedAt ? `Came back ${formatRelative(message.convertedAt, now)}` : null,
      };
    case "holdout":
      return {
        label: "Held out on purpose",
        tone: "info",
        note: "Not sent. This customer was in the group that gets nothing, so the campaign's effect can be measured.",
      };
    case "queued":
      return {
        label: "Waiting",
        tone: "warn",
        note: message.scheduledFor ? `Goes out ${formatDateTime(message.scheduledFor, timeZone)}, after quiet hours.` : null,
      };
    case "skipped":
      return { label: "Not sent", tone: "neutral", note: `${skipReasonLabel(message.skipReason)}.` };
  }
}

async function Profile({ params }: Pick<PageProps<"/dashboard/customers/[id]">, "params">) {
  const { business, program } = await requireBusiness();
  const { id } = await params;
  const db = await getDb();
  const now = new Date();
  const profile = await getCustomerProfile(db, business, program, id, now);
  if (!profile) notFound();
  const { card, summary } = profile;
  const names = await campaignNames(db, business.id);
  const name = customerName(card.displayName, card.scanCode);
  const tz = business.timezone;
  const readyRewards = profile.rewards.filter((reward) => rewardStatus(reward, now, tz).ready);
  const segments = summary.segments.filter((segment) => segment !== summary.lifecycle && segment !== "removed");
  const mainSegment = (["reward_waiting", "close_to_reward"] as const).find((segment) => segments.includes(segment));
  const otherSegments = segments.filter((segment) => segment !== mainSegment);

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/dashboard/customers" className="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Customers
        </Link>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {summary.removed ? (
                <Badge>Card removed</Badge>
              ) : mainSegment ? (
                <SegmentBadge segment={mainSegment} />
              ) : (
                <LifecycleBadge lifecycle={summary.lifecycle} />
              )}
              {summary.blocked ? <Badge tone="bad">Blocked</Badge> : null}
              {!card.marketingOptIn ? (
                <Badge>
                  <BellOff aria-hidden="true" />
                  Promotions off
                </Badge>
              ) : null}
              {card.tags.map((tag) => (
                <Badge key={tag} tone="ink">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AdjustStampsDialog cardId={card.id} stamps={card.stamps} required={program.stampsRequired} />
            <GrantRewardDialog cardId={card.id} rewardTitle={program.rewardTitle} />
            <MessageDialog
              cardId={card.id}
              capPerWeek={business.settings.marketingCapPerWeek}
              disabled={summary.removed}
            />
            <MoreMenu label="More actions">
              <BlockDialog cardId={card.id} blocked={summary.blocked} />
            </MoreMenu>
          </div>
        </header>
      </div>

      {summary.blocked ? (
        <p role="status" className="rounded-xl border border-bad/25 bg-bad-soft px-4 py-3 text-sm text-bad">
          This card is blocked. Taps and staff scans are refused and it gets no messages until you unblock it.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="mx-auto w-full max-w-[340px] [zoom:0.65]">
            <WalletCard
              design={business.design}
              businessName={business.name}
              stamps={card.stamps}
              stampsRequired={program.stampsRequired}
              rewardTitle={program.rewardTitle}
              rewardsAvailable={summary.rewardsAvailable}
              message={card.currentMessage}
            />
            <p className="mt-2 text-center font-mono text-xs tracking-wider text-muted">{card.scanCode}</p>
          </div>

          <Card>
            <CardHeader title="About" />
            <CardBody>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
                <Fact label="Visits" value={formatNumber(card.visitCount)} note={`${summary.visits30d} in the last 30 days`} />
                <Fact
                  label="Spend (est.)"
                  value={formatMoney(summary.spendCents)}
                  note="Recorded amounts, else your average order"
                />
                <Fact
                  label="Usual gap"
                  value={summary.avgGapDays === null ? "–" : `${formatGap(summary.avgGapDays)}`}
                  note={
                    summary.avgGapDays === null
                      ? "Needs two visits"
                      : `At risk after ${Math.round(atRiskAfterDays(summary.avgGapDays))} days away`
                  }
                />
                <Fact
                  label="Last visit"
                  value={card.lastVisitAt ? formatRelative(card.lastVisitAt, now) : "Not yet"}
                  note={card.lastVisitAt ? formatDateTime(card.lastVisitAt, tz) : "Joined without visiting"}
                />
                <Fact
                  label="Member since"
                  value={formatShortDate(card.joinedAt, tz)}
                  note={SOURCE_NAMES[card.source] ?? card.source}
                />
                {mainSegment || otherSegments.length > 0 ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">Also in</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {mainSegment && !summary.removed ? <LifecycleBadge lifecycle={summary.lifecycle} /> : null}
                      {otherSegments.map((segment) => (
                        <SegmentBadge key={segment} segment={segment} />
                      ))}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {card.birthdayMonth || card.phone || card.email || card.removedAt ? (
                <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-[13px] text-ink-2">
                  {card.birthdayMonth && card.birthdayDay ? (
                    <li className="flex items-center gap-2">
                      <Cake className="size-4 text-muted" aria-hidden="true" />
                      Birthday {MONTHS[card.birthdayMonth - 1]} {card.birthdayDay}
                    </li>
                  ) : null}
                  {card.phone ? (
                    <li className="flex items-center gap-2">
                      <Phone className="size-4 text-muted" aria-hidden="true" />
                      {card.phone}
                    </li>
                  ) : null}
                  {card.email ? (
                    <li className="flex items-center gap-2">
                      <Mail className="size-4 text-muted" aria-hidden="true" />
                      {card.email}
                    </li>
                  ) : null}
                  {card.removedAt ? (
                    <li className="flex items-center gap-2">
                      <CalendarClock className="size-4 text-muted" aria-hidden="true" />
                      Removed their card {formatShortDate(card.removedAt, tz)}
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Notes and tags" description="Private to your team" />
            <CardBody>
              <NotesForm cardId={card.id} notes={card.notes ?? ""} tags={card.tags} />
            </CardBody>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader
              title="Rewards"
              description={`${readyRewards.length > 0 ? `${readyRewards.length} ready to use` : "Nothing waiting"} · ${summary.rewardsRedeemed} redeemed · ${formatNumber(card.lifetimeStamps)} stamps ever`}
            />
            <CardBody className="flex flex-col gap-4">
              {profile.activeOffers.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {profile.activeOffers.map((offer) => (
                    <li key={offer.id} className="flex items-start gap-3 rounded-xl bg-brand-soft px-3 py-2.5">
                      <Ticket className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                      <div className="min-w-0 text-[13px]">
                        <p className="font-medium text-ink">Offer on their card: {offer.title}</p>
                        <p className="text-ink-2">
                          {offer.description}
                          {offer.expiresAt ? ` Ends ${formatDateTime(offer.expiresAt, tz)}.` : ""} Applies on their next
                          visit.
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {profile.rewards.length === 0 ? (
                <p className="text-[13px] text-muted">No rewards earned yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {profile.rewards.map((reward) => {
                    const status = rewardStatus(reward, now, tz);
                    return (
                      <li key={reward.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-ink">
                            {reward.title}{" "}
                            <span className="text-muted">
                              · {reward.source === "earned" ? "earned" : "granted"} {formatShortDate(reward.earnedAt, tz)}
                            </span>
                          </p>
                          {status.ready && reward.expiresAt ? (
                            <p className="text-xs text-muted">Expires {formatShortDate(reward.expiresAt, tz)}</p>
                          ) : null}
                        </div>
                        <Badge tone={status.tone}>{status.label}</Badge>
                        {status.ready ? <VoidRewardDialog rewardId={reward.id} rewardTitle={reward.title} /> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="History" description="Every stamp, reward and change on this card, newest first" />
            <CardBody>
              <ol className="flex flex-col">
                {profile.events.map((event, index) => {
                  const text = describeEvent(event);
                  return (
                    <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {index < profile.events.length - 1 ? (
                        <span aria-hidden="true" className="absolute top-3 bottom-0 left-[5px] w-px bg-line" />
                      ) : null}
                      <span
                        aria-hidden="true"
                        className={cn("relative mt-1.5 size-[11px] shrink-0 rounded-full ring-2 ring-surface", DOT_TONES[text.tone])}
                      />
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm text-ink", event.undoneAt && "text-muted line-through")}>{text.title}</p>
                        {text.detail ? <p className="text-[13px] text-muted">{text.detail}</p> : null}
                        {event.undoneAt ? <p className="text-[13px] text-warn">Undone {formatDateTime(event.undoneAt, tz)}</p> : null}
                      </div>
                      <time dateTime={event.createdAt.toISOString()} className="shrink-0 text-xs whitespace-nowrap text-muted">
                        {formatDateTime(event.createdAt, tz)}
                      </time>
                    </li>
                  );
                })}
              </ol>
              {profile.events.length >= 100 ? (
                <p className="mt-3 text-[13px] text-muted">Showing the latest 100 events.</p>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Messages"
              description="What this customer was sent, and what was held back and why"
            />
            <CardBody>
              {profile.messages.length === 0 ? (
                <p className="text-[13px] text-muted">No messages yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {profile.messages.map((message) => {
                    const status = messageStatus(message, now, tz);
                    const campaign = message.campaignId ? names.get(message.campaignId) : null;
                    return (
                      <li key={message.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={status.tone}>{status.label}</Badge>
                          <Badge>{message.kind === "marketing" ? "Promotion" : "Card update"}</Badge>
                          {campaign ? (
                            <Link
                              href={`/dashboard/promotions/${message.campaignId}`}
                              className="text-xs text-muted hover:text-ink hover:underline"
                            >
                              {campaign}
                            </Link>
                          ) : null}
                          <time dateTime={message.createdAt.toISOString()} className="ml-auto text-xs text-muted">
                            {formatDateTime(message.sentAt ?? message.createdAt, tz)}
                          </time>
                        </div>
                        <p className="text-sm text-ink">{message.body}</p>
                        {status.note ? <p className="text-[13px] text-muted">{status.note}</p> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}

function formatGap(days: number): string {
  if (days < 1.5) return "Daily";
  return `Every ${days < 10 ? days.toFixed(1).replace(/\.0$/, "") : Math.round(days)} days`;
}

function Fact({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-[15px] font-semibold text-ink">{value}</dd>
      {note ? <dd className="text-xs text-muted">{note}</dd> : null}
    </div>
  );
}
