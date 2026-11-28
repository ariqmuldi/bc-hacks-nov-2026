import { BadgeCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { desc, sql } from "drizzle-orm";
import { Logo } from "@/components/logo";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireAdmin } from "@/lib/auth/dal";
import { databaseMode, getDb, rows } from "@/lib/db/client";
import { auditLog } from "@/lib/db/schema";
import { lastTick } from "@/lib/services/scheduler";
import { formatDateTime, formatRelative } from "@/lib/time";
import { resetDemoData, runSchedulerNow, setPaused, setVerified } from "./actions";

export const metadata: Metadata = { title: "Admin console" };

export default function AdminPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between">
        <Logo href="/" />
        <LinkButton href="/dashboard" variant="secondary" size="sm">
          Back to dashboard
        </LinkButton>
      </div>
      <PageHeader
        title="Admin console"
        description="For the Loop team: verify businesses before they appear in the app, pause a business in an emergency, and keep an eye on background work."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Admin />
      </Suspense>
    </div>
  );
}

type BusinessRow = {
  id: string;
  name: string;
  slug: string;
  category: string;
  status: string;
  is_demo: boolean;
  verified: boolean;
  created_ms: number;
  members: number;
  messages_7d: number;
  removals_7d: number;
};

async function Admin() {
  await requireAdmin();
  const db = await getDb();
  const now = new Date();
  const list = await rows<BusinessRow>(
    db,
    sql`
      select b.id, b.name, b.slug, b.category, b.status, b.is_demo,
             (b.verified_at is not null) as verified,
             (extract(epoch from b.created_at) * 1000)::float8 as created_ms,
             (select count(*) from cards c where c.business_id = b.id and c.removed_at is null)::int as members,
             (select count(*) from messages m where m.business_id = b.id and m.kind = 'marketing' and m.status = 'sent'
                and m.sent_at > now() - interval '7 days')::int as messages_7d,
             (select count(*) from cards c where c.business_id = b.id and c.removed_at > now() - interval '7 days')::int as removals_7d
      from businesses b
      order by b.verified_at is not null, b.created_at desc
    `,
  );
  const audit = await db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(25);
  const last = lastTick();
  const waiting = list.filter((business) => !business.verified && business.status === "live").length;

  return (
    <>
      <Card>
        <CardHeader
          title="Businesses"
          description={
            waiting > 0
              ? `${waiting} live ${waiting === 1 ? "business is" : "businesses are"} waiting for verification.`
              : "Every live business is verified."
          }
        />
        <CardBody className="overflow-x-auto p-0 pt-4">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-y border-line bg-sunken text-[13px] text-muted">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">Business</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Members</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Promos, 7 days</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Removals, 7 days</th>
                <th scope="col" className="px-3 py-2 font-medium">Joined</th>
                <th scope="col" className="px-5 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((business) => (
                <tr key={business.id} className="border-b border-line last:border-0">
                  <td className="px-5 py-3">
                    <p className="font-medium text-ink">{business.name}</p>
                    <p className="text-[13px] text-muted">
                      {business.category.replace("_", " ")} · /{business.slug}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={business.status === "live" ? "good" : business.status === "paused" ? "bad" : "warn"}>
                        {business.status}
                      </Badge>
                      {business.verified ? (
                        <Badge tone="info">
                          <BadgeCheck aria-hidden="true" />
                          Verified
                        </Badge>
                      ) : (
                        <Badge>Not verified</Badge>
                      )}
                      {business.is_demo ? <Badge>Demo</Badge> : null}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{business.members.toLocaleString("en-CA")}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{business.messages_7d.toLocaleString("en-CA")}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{business.removals_7d.toLocaleString("en-CA")}</td>
                  <td className="px-3 py-3 whitespace-nowrap text-muted">
                    {formatRelative(new Date(business.created_ms), now)}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-2">
                      <form action={setVerified}>
                        <input type="hidden" name="businessId" value={business.id} />
                        <input type="hidden" name="verified" value={business.verified ? "false" : "true"} />
                        <SubmitButton variant={business.verified ? "ghost" : "primary"} size="sm">
                          {business.verified ? "Unverify" : "Verify"}
                        </SubmitButton>
                      </form>
                      {business.status !== "draft" ? (
                        <form action={setPaused}>
                          <input type="hidden" name="businessId" value={business.id} />
                          <input type="hidden" name="paused" value={business.status === "paused" ? "false" : "true"} />
                          <SubmitButton variant={business.status === "paused" ? "secondary" : "danger"} size="sm">
                            {business.status === "paused" ? "Resume" : "Pause"}
                          </SubmitButton>
                        </form>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Background work"
            description="Automations and the demo simulator run once a minute on this server."
            action={
              <form action={runSchedulerNow}>
                <SubmitButton variant="secondary" size="sm" pendingLabel="Running…">
                  Run now
                </SubmitButton>
              </form>
            }
          />
          <CardBody className="text-sm text-ink-2">
            {last && "ranAt" in last ? (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
                <dt className="text-muted">Last run</dt>
                <dd>{formatDateTime(new Date(last.ranAt))}</dd>
                <dt className="text-muted">Messages sent</dt>
                <dd>{last.automations.sent}</dd>
                <dt className="text-muted">Waiting for quiet hours to end</dt>
                <dd>{last.automations.queued}</dd>
                <dt className="text-muted">Held out to measure lift</dt>
                <dd>{last.automations.holdout}</dd>
                <dt className="text-muted">Campaigns auto-paused</dt>
                <dd>{last.automations.pausedCampaigns}</dd>
                <dt className="text-muted">Simulated demo visits</dt>
                <dd>{last.demo.enabled ? last.demo.visits : "Simulator is off"}</dd>
              </dl>
            ) : (
              <p className="text-muted">No run has finished since this server started.</p>
            )}
            <p className="mt-4 text-[13px] text-muted">
              Database: {databaseMode() === "postgres" ? "PostgreSQL (DATABASE_URL)" : "embedded, stored in web/.data"}.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Demo data" description="Start the demo over with a fresh sample café and its history." />
          <CardBody>
            <Dialog
              trigger="Reset everything to the demo"
              triggerVariant="danger"
              title="Reset all data?"
              description="This deletes every business, customer, card and account on this server, real ones included, then loads the demo again. You'll be signed out. It can't be undone."
            >
              <form action={resetDemoData} className="flex flex-col gap-4">
                <Field label='Type RESET to confirm' htmlFor="confirm">
                  <Input id="confirm" name="confirm" autoComplete="off" required pattern="RESET" />
                </Field>
                <SubmitButton variant="danger" pendingLabel="Resetting…">
                  Delete everything and reload the demo
                </SubmitButton>
              </form>
            </Dialog>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Recent changes" description="The latest entries from every business's audit log." />
        <CardBody className="p-0 pt-3">
          <ul className="divide-y divide-line">
            {audit.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-2.5 text-sm">
                <span className="text-ink-2">
                  <span className="font-medium text-ink">{entry.actorName || entry.actorType}</span> · {entry.summary}
                </span>
                <time className="text-[13px] text-muted" dateTime={entry.createdAt.toISOString()}>
                  {formatRelative(entry.createdAt, now)}
                </time>
              </li>
            ))}
            {audit.length === 0 ? <li className="px-5 py-6 text-center text-[13px] text-muted">Nothing yet.</li> : null}
          </ul>
        </CardBody>
      </Card>
    </>
  );
}
