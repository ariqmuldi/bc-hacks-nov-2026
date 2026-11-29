import { ChevronLeft, ChevronRight, Gift, Megaphone, Search, Users } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { LinkButton, buttonClass } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { MoreMenu } from "@/components/ui/more-menu";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { SEGMENTS } from "@/lib/db/json-types";
import type { Segment } from "@/lib/db/json-types";
import { SEGMENT_DESCRIPTIONS, SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import { formatMoney, formatNumber } from "@/lib/format";
import { CUSTOMER_SORTS, listCustomers, segmentCounts } from "@/lib/services/customers";
import type { CustomerSort } from "@/lib/services/customers";
import { formatRelative, formatShortDate } from "@/lib/time";
import { LifecycleBadge, StampMeter, customerName } from "./_components/customer-bits";
import { SortSelect } from "./_components/sort-select";

export const metadata: Metadata = { title: "Customers" };

const PAGE_SIZE = 15;

const SORT_LABELS: Record<CustomerSort, string> = {
  recent: "Most recent visit",
  visits: "Most visits",
  spend: "Highest spend",
  progress: "Closest to a reward",
  joined: "Newest members",
  name: "Name",
};

const EMPTY_SEGMENT: Record<Segment, string> = {
  all: "No one has joined yet. Customers appear here as soon as they tap or scan to join.",
  new: "Nobody has joined in the last 14 days.",
  regular: "No one has visited twice in the last 30 days yet.",
  vip: "VIPs are your top 10% by visits over 90 days. They show up once members have 5 or more visits.",
  at_risk: "Nobody is at risk right now. Your regulars are coming back on schedule.",
  lapsed: "Nobody has gone 30 days without a visit.",
  close_to_reward: "Nobody is 1 or 2 stamps away from a reward right now.",
  reward_waiting: "No unused rewards right now.",
  removed: "Nobody has removed their card.",
};

type Query = { segment: Segment; search: string; sort: CustomerSort; page: number };

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function parseQuery(params: Record<string, string | string[] | undefined>): Query {
  const page = Number.parseInt(first(params.page), 10);
  return {
    segment: SEGMENTS.find((segment) => segment === first(params.segment)) ?? "all",
    search: first(params.q).trim().slice(0, 80),
    sort: CUSTOMER_SORTS.find((sort) => sort === first(params.sort)) ?? "recent",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** A link to this list with some of the current filters changed. Defaults are left out of the URL. */
function hrefFor(query: Query, changes: Partial<Query>): string {
  const next = { ...query, ...changes };
  const params = new URLSearchParams();
  if (next.segment !== "all") params.set("segment", next.segment);
  if (next.search) params.set("q", next.search);
  if (next.sort !== "recent") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `/dashboard/customers?${text}` : "/dashboard/customers";
}

export default function CustomersPage(props: PageProps<"/dashboard/customers">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Customers({ searchParams }: Pick<PageProps<"/dashboard/customers">, "searchParams">) {
  const { business, program } = await requireBusiness();
  const requested = parseQuery(await searchParams);
  const db = await getDb();
  const now = new Date();
  const counts = await segmentCounts(db, business, program, now);
  const listPage = (page: number) =>
    listCustomers(db, {
      business,
      program,
      segment: requested.segment,
      search: requested.search,
      sort: requested.sort,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
      now,
    });
  const firstTry = await listPage(requested.page);
  const pages = Math.max(1, Math.ceil(firstTry.total / PAGE_SIZE));
  // A page past the end (an old link, or the list shrank) shows the last page instead of an empty one.
  const query = requested.page > pages ? { ...requested, page: pages } : requested;
  const { rows, total } = query.page === requested.page ? firstTry : await listPage(query.page);
  const firstShown = total === 0 ? 0 : (query.page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(total, query.page * PAGE_SIZE);
  const spendNote = `Recorded order amounts where staff entered them, otherwise your average order value of ${formatMoney(business.avgOrderValueCents, { alwaysCents: true })} per visit.`;

  return (
    <>
      <PageHeader
        title="Customers"
        actions={
          <LinkButton
            href={`/dashboard/promotions?add=1&segment=${query.segment}`}
            variant={query.segment === "removed" ? "secondary" : "primary"}
          >
            <Megaphone aria-hidden="true" />
            Message {query.segment === "all" ? "everyone" : "this segment"}
          </LinkButton>
        }
      />

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <LinkTabs
            label="Segments"
            active={query.segment}
            items={SEGMENTS.filter((segment) => segment !== "removed" || query.segment === "removed").map((segment) => ({
              key: segment,
              label: SEGMENT_LABELS[segment],
              count: counts[segment],
              href: hrefFor(query, { segment, page: 1 }),
            }))}
          />
          {query.segment === "removed" ? null : (
            <MoreMenu label="More segments" align="start">
              <Link href={hrefFor(query, { segment: "removed", page: 1 })} className={buttonClass("ghost", "sm")}>
                {SEGMENT_LABELS.removed} ({formatNumber(counts.removed)})
              </Link>
            </MoreMenu>
          )}
        </div>
        {query.segment === "at_risk" || query.segment === "lapsed" ? (
          <p className="text-[13px] text-muted">{SEGMENT_DESCRIPTIONS[query.segment]}.</p>
        ) : null}
      </div>

      <Card>
        <Form action="/dashboard/customers" className="flex flex-wrap items-end gap-3 border-b border-line p-4">
          {query.segment !== "all" ? <input type="hidden" name="segment" value={query.segment} /> : null}
          <label className="flex min-w-56 flex-1 flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink-2">Search</span>
            <span className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 size-4 text-faint" aria-hidden="true" />
              <Input
                name="q"
                type="search"
                defaultValue={query.search}
                placeholder="Name, card code, phone or email"
                className="pl-9"
              />
            </span>
          </label>
          <label className="flex w-56 flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink-2">Sort by</span>
            <SortSelect key={query.sort} name="sort" defaultValue={query.sort}>
              {CUSTOMER_SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {SORT_LABELS[sort]}
                </option>
              ))}
            </SortSelect>
          </label>
          <button type="submit" className={buttonClass("secondary")}>
            Search
          </button>
          {query.search ? (
            <Link href={hrefFor(query, { search: "", page: 1 })} className={buttonClass("ghost")}>
              Clear search
            </Link>
          ) : null}
        </Form>

        {rows.length === 0 ? (
          <EmptyState
            icon={<Users aria-hidden="true" />}
            title={query.search ? `No one matches "${query.search}"` : "Nobody here"}
            description={query.search ? "Try a shorter name or the code printed under their card's QR." : EMPTY_SEGMENT[query.segment]}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-[13px] text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Stamps
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Visits
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    <span title={spendNote}>
                      Spend (est.)<span className="sr-only">. {spendNote}</span>
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Last visit
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Joined
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-canvas">
                    <td className="px-4 py-2.5">
                      <Link href={`/dashboard/customers/${row.id}`} className="font-medium text-ink hover:underline">
                        {customerName(row.displayName, row.scanCode)}
                      </Link>
                      <p className="font-mono text-[11px] text-faint">{row.scanCode}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="flex flex-wrap gap-1">
                        {row.removed ? <Badge>Card removed</Badge> : <LifecycleBadge lifecycle={row.lifecycle} />}
                        {row.blocked ? <Badge tone="bad">Blocked</Badge> : null}
                        {row.rewardsAvailable > 0 ? (
                          <Badge tone="good">
                            <Gift aria-hidden="true" />
                            {row.rewardsAvailable === 1 ? "Reward ready" : `${row.rewardsAvailable} rewards ready`}
                          </Badge>
                        ) : null}
                        {!row.marketingOptIn ? <Badge>No promotions</Badge> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <StampMeter stamps={row.stamps} required={program.stampsRequired} />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(row.visitCount)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatMoney(row.spendCents)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-2">
                      {row.lastVisitAt ? formatRelative(row.lastVisitAt, now) : "No visit yet"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-2">
                      {formatShortDate(row.joinedAt, business.timezone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-muted">
          <p>
            {total === 0
              ? "0 customers"
              : `Showing ${formatNumber(firstShown)}–${formatNumber(lastShown)} of ${formatNumber(total)}`}
          </p>
          {pages > 1 ? (
            <nav aria-label="Pages" className="flex items-center gap-2">
              {query.page > 1 ? (
                <Link href={hrefFor(query, { page: query.page - 1 })} className={buttonClass("secondary", "sm")}>
                  <ChevronLeft aria-hidden="true" />
                  Previous
                </Link>
              ) : null}
              <span className="tabular-nums">
                Page {query.page} of {pages}
              </span>
              {query.page < pages ? (
                <Link href={hrefFor(query, { page: query.page + 1 })} className={buttonClass("secondary", "sm")}>
                  Next
                  <ChevronRight aria-hidden="true" />
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
      </Card>
    </>
  );
}
