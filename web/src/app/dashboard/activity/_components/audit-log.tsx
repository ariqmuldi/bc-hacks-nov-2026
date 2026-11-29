import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { getDb } from "@/lib/db/client";
import type { Business } from "@/lib/db/schema";
import { formatNumber } from "@/lib/format";
import { countAuditLog, listAuditLog } from "@/lib/services/staff";
import { formatDateTime } from "@/lib/time";
import { Pager } from "./pager";

const PAGE_SIZE = 15;

/** Manual adjustments, setting changes and team changes (DASH-24). */
type Props = {
  business: Business;
  /** The requested page, from `?page=`. Out-of-range values are clamped. */
  requestedPage: number;
};

export async function AuditLog({ business, requestedPage }: Props) {
  const db = await getDb();
  const total = await countAuditLog(db, business.id);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Number.isInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const entries = await listAuditLog(db, business.id, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const href = (nextPage: number) => `/dashboard/activity?filter=audit${nextPage > 1 ? `&page=${nextPage}` : ""}`;
  const TYPE_LABELS: Record<string, string> = {
    user: "Team",
    staff: "Staff",
    system: "Automatic",
    ai: "Assistant",
    admin: "Loop admin",
  };
  return (
    <Card>
      <CardHeader
        title="Audit log"
        description={`${formatNumber(total)} manual adjustments, setting changes and team changes, newest first, with who made them.`}
      />
      {entries.length === 0 ? (
        <EmptyState title="Nothing logged yet" description="Manual stamp changes and setting changes will appear here." />
      ) : (
        <div className="mt-3 overflow-x-auto border-t border-line">
          <table className="w-full min-w-[560px] text-left text-[13px]">
            <thead className="bg-sunken text-muted">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">
                  When
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Who
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  What changed
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-t border-line align-top">
                  <td className="px-5 py-2 whitespace-nowrap text-muted">
                    {formatDateTime(entry.createdAt, business.timezone)}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="text-ink">{entry.actorName || "Loop"}</span>{" "}
                    <span className="text-muted">· {TYPE_LABELS[entry.actorType] ?? entry.actorType}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-2">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} pages={pages} href={href} />
    </Card>
  );
}
