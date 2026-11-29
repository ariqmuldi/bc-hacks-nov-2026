import { KeyRound, Plus, ScanLine, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { QrCode } from "@/components/qr-code";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/request";
import { listManagers, listStaff, staffActionCounts } from "@/lib/services/staff";
import { formatRelative, formatShortDate } from "@/lib/time";
import { removeManagerAction, removeStaffAction, toggleStaffAction } from "./actions";
import { AddManagerForm, AddStaffForm, ChangePinForm } from "./_components/team-forms";

export const metadata: Metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team />
    </Suspense>
  );
}

const ROLES = [
  { name: "Owner", can: "Everything, including who manages the business." },
  { name: "Manager", can: "Customers, campaigns, manual adjustments, analytics and settings." },
  { name: "Staff", can: "Staff mode only: stamp, redeem, look up a customer, undo. No exports, no messaging." },
];

async function Team() {
  const { business, user, role } = await requireBusiness();
  const db = await getDb();
  const now = new Date();
  const staff = await listStaff(db, business.id);
  const managers = await listManagers(db, business.id);
  const actionCounts = await staffActionCounts(db, business.id);
  const staffUrl = `${await getBaseUrl()}/staff/${business.slug}`;
  const isOwner = role === "owner";

  return (
    <>
      <PageHeader
        title="Team"
        description="Staff sign in to staff mode with a PIN. Owners and managers sign in to this dashboard with their own account."
        actions={
          <Dialog
            trigger={
              <>
                <Plus aria-hidden="true" />
                Add staff member
              </>
            }
            triggerVariant="primary"
            title="Add a staff member"
            description="They'll sign in to staff mode on the counter device with this PIN."
          >
            <AddStaffForm />
          </Dialog>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Staff" description="Their stamps and redemptions appear under their name in Activity." />
          {staff.length === 0 ? (
            <EmptyState
              icon={<UserPlus aria-hidden="true" />}
              title="No staff yet"
              description="Add the people who work the counter. Until then, you can use staff mode yourself from the sidebar."
            />
          ) : (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {staff.map((member) => (
                <li key={member.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="flex items-center gap-2 text-sm font-medium text-ink">
                      {member.name}
                      {member.active ? null : <Badge tone="neutral">Deactivated</Badge>}
                    </p>
                    <p className="text-[13px] text-muted">
                      {member.lastActiveAt
                        ? `Last signed in ${formatRelative(member.lastActiveAt, now)}`
                        : "Hasn't signed in yet"}{" "}
                      · added {formatShortDate(member.createdAt, business.timezone)}
                    </p>
                  </div>
                  <Dialog
                    trigger={
                      <>
                        <KeyRound aria-hidden="true" />
                        Change PIN
                      </>
                    }
                    triggerSize="sm"
                    title="Change PIN"
                  >
                    <ChangePinForm staffId={member.id} name={member.name} />
                  </Dialog>
                  <form action={toggleStaffAction}>
                    <input type="hidden" name="staffId" value={member.id} />
                    <input type="hidden" name="active" value={member.active ? "false" : "true"} />
                    <SubmitButton variant={member.active ? "danger" : "secondary"} size="sm" pendingLabel="Saving…">
                      {member.active ? "Deactivate" : "Reactivate"}
                    </SubmitButton>
                  </form>
                  {(actionCounts.get(member.id) ?? 0) === 0 ? (
                    <form action={removeStaffAction}>
                      <input type="hidden" name="staffId" value={member.id} />
                      <SubmitButton variant="ghost" size="sm" pendingLabel="Removing…" className="text-bad">
                        Remove
                      </SubmitButton>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Staff mode link" description="Open it on the counter phone or tablet and add it to the home screen." />
          <CardBody className="flex flex-col items-start gap-3">
            <div className="w-36 overflow-hidden rounded-xl border border-line p-1.5">
              <QrCode value={staffUrl} label="Open staff mode" />
            </div>
            <p className="font-mono text-xs break-all text-ink-2">{staffUrl}</p>
            <LinkButton href={`/staff/${business.slug}`} variant="secondary" size="sm" external>
              <ScanLine aria-hidden="true" />
              Open staff mode
            </LinkButton>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Owners and managers" description="People who can sign in to this dashboard." />
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {managers.map((member) => (
            <li key={member.userId} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <p className="flex items-center gap-2 text-sm font-medium text-ink">
                  {member.name}
                  <Badge tone={member.role === "owner" ? "ink" : "neutral"}>{member.role === "owner" ? "Owner" : "Manager"}</Badge>
                  {member.userId === user.id ? <span className="text-[13px] font-normal text-muted">(you)</span> : null}
                </p>
                <p className="truncate text-[13px] text-muted">{member.email}</p>
              </div>
              {isOwner && member.role === "manager" ? (
                <form action={removeManagerAction}>
                  <input type="hidden" name="userId" value={member.userId} />
                  <SubmitButton variant="danger" size="sm" pendingLabel="Removing…">
                    Remove
                  </SubmitButton>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        <CardBody className="border-t border-line">
          {isOwner ? (
            <AddManagerForm />
          ) : (
            <p className="text-[13px] text-muted">Only an owner can add or remove managers.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="What each role can do" />
        <CardBody>
          <dl className="grid gap-3 sm:grid-cols-3">
            {ROLES.map((item) => (
              <div key={item.name} className="rounded-xl border border-line p-4">
                <dt className="text-sm font-semibold text-ink">{item.name}</dt>
                <dd className="mt-1 text-[13px] text-muted">{item.can}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
    </>
  );
}
