import { Download, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge, Card, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import type { BadgeTone } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db/client";
import { EVENT_FILTERS, describeLogEvent } from "@/lib/domain/event-text";
import type { EventTone } from "@/lib/domain/event-text";
import { formatMoney, formatNumber } from "@/lib/format";
import { actorLabel, actorNames, countActivity } from "@/lib/services/activity";
import { recentActivity } from "@/lib/services/analytics";
import { memberLabel } from "@/lib/services/staff";
import { formatDateTime } from "@/lib/time";
import { AuditLog } from "./_components/audit-log";
import { Pager } from "./_components/pager";

export const metadata: Metadata = { title: "Activity" };

const PAGE_SIZE = 15;

const TONES: Record<EventTone, BadgeTone> = {
  good: "good",
  brand: "brand",
  info: "info",
  warn: "warn",
  bad: "bad",
  neutral: "neutral",
};

export default function ActivityPage(props: PageProps<"/dashboard/activity">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Activity({ searchParams }: Pick<PageProps<"/dashboard/activity">, "searchParams">) {
  const { business } = await requireBusiness();
  const params = await searchParams;
  const showAudit = params.filter === "audit";
  const filter = EVENT_FILTERS.find((item) => item.key === params.filter) ?? EVENT_FILTERS[0];
  const requestedPage = Number(typeof params.page === "string" ? params.page : "1");
  const db = await getDb();

  const total = await countActivity(db, business, filter.types);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Number.isInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const events = await recentActivity(db, business, {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    types: filter.types,
  });
  const names = await actorNames(db, business.id);
  const href = (nextPage: number) =>
    `/dashboard/activity?filter=${filter.key}${nextPage > 1 ? `&page=${nextPage}` : ""}`;

  return (
    <>
      <PageHeader
        title="Activity"
        description="Every stamp, join, redemption and manual change, with who did it."
        actions={
          // A file download, not a page, so a plain link is right here.
          <a href="/dashboard/activity/export" download className={buttonClass("secondary")}>
            <Download aria-hidden="true" />
            Export CSV
          </a>
        }
      />

      <LinkTabs
        label="Activity type"
        active={showAudit ? "audit" : filter.key}
        items={[...EVENT_FILTERS, { key: "audit", label: "Audit log" }].map((item) => ({
          key: item.key,
          label: item.label,
          href: `/dashboard/activity?filter=${item.key}`,
        }))}
        className="self-start"
      />

      {showAudit ? (
        <AuditLog business={business} requestedPage={requestedPage} />
      ) : (
      <Card>
        <CardHeader
          title="Event log"
          description={`${formatNumber(total)} ${total === 1 ? "event" : "events"}${filter.key === "all" ? "" : ` in "${filter.label}"`}, newest first`}
        />
        {events.length === 0 ? (
          <EmptyState
            icon={<History aria-hidden="true" />}
            title="Nothing here yet"
            description="Events of this kind will be listed as they happen."
          />
        ) : (
          <div className="mt-4 overflow-x-auto border-t border-line">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="bg-sunken text-muted">
                <tr>
                  <th scope="col" className="px-5 py-2 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    What happened
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Stamps
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Order
                  </th>
                  <th scope="col" className="px-5 py-2 font-medium">
                    Who
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const text = describeLogEvent(event);
                  return (
                    <tr key={event.id} className={cn("border-t border-line align-top", event.undone && "text-muted")}>
                      <td className="px-5 py-2.5 whitespace-nowrap text-muted">
                        {formatDateTime(event.createdAt, business.timezone)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Link href={`/dashboard/customers/${event.cardId}`} className="font-medium text-ink hover:underline">
                          {memberLabel({ displayName: event.customer, scanCode: event.scanCode })}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={TONES[text.tone]}>{text.title}</Badge>
                          {event.undone ? <Badge tone="neutral">Undone</Badge> : null}
                        </span>
                        {text.detail ? <span className="mt-0.5 block text-muted">{text.detail}</span> : null}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {event.stampsDelta === 0 ? "" : event.stampsDelta > 0 ? `+${event.stampsDelta}` : event.stampsDelta}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {event.amountCents === null ? "" : formatMoney(event.amountCents, { alwaysCents: true })}
                      </td>
                      <td className="px-5 py-2.5 whitespace-nowrap text-ink-2">{actorLabel(event, names)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={page} pages={pages} href={href} />
      </Card>
      )}
    </>
  );
}
