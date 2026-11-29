import { Plus, Tag } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { listBusinessOffers } from "@/lib/services/offers";
import type { OfferRow } from "@/lib/services/offers";
import { centsToDollarsInput } from "@/lib/services/staff-utils";
import { formatDateTime, zonedParts } from "@/lib/time";
import { deleteOfferAction, endOfferAction } from "./actions";
import { CreateOfferForm } from "./_components/offer-form";
import { ProgramForm } from "./_components/program-form";

export const metadata: Metadata = { title: "Program & offers" };

export default function ProgramPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProgramAndOffers />
    </Suspense>
  );
}

const STATUS_BADGE = {
  active: { tone: "good", label: "Running" },
  scheduled: { tone: "info", label: "Scheduled" },
  ended: { tone: "neutral", label: "Ended" },
} as const;

async function ProgramAndOffers() {
  const { business, program } = await requireBusiness();
  const db = await getDb();
  const now = new Date();
  const offers = await listBusinessOffers(db, business.id, now);
  const local = zonedParts(now, business.timezone);
  const pad = (value: number) => String(value).padStart(2, "0");
  const defaultStart = `${local.year}-${pad(local.month)}-${pad(local.day)}T${pad(local.hour)}:${pad(local.minute)}`;
  const open = offers.filter((row) => row.status !== "ended");
  const ended = offers.filter((row) => row.status === "ended");

  return (
    <>
      <PageHeader
        title="Program & offers"
        description="The rules of your stamp card, and time-limited offers that apply automatically at the tap."
        actions={
          <LinkButton href="/dashboard/card" variant="secondary">
            Edit card design
          </LinkButton>
        }
      />

      <Card>
        <CardHeader
          title="Stamp card rules"
          description="Changing a rule never erases anyone's stamps. You'll see who is affected before you save."
        />
        <CardBody>
          <ProgramForm
            initial={{
              name: program.name,
              stampsRequired: String(program.stampsRequired),
              stampsPerVisit: String(program.stampsPerVisit),
              rewardTitle: program.rewardTitle,
              rewardDescription: program.rewardDescription,
              rewardValue: centsToDollarsInput(program.rewardValueCents),
              rewardCost: centsToDollarsInput(program.rewardCostCents),
              welcomeStamps: String(program.welcomeStamps),
              cooldownMinutes: String(program.cooldownMinutes),
              dailyMaxStamps: String(program.dailyMaxStamps),
              rewardExpiryDays: program.rewardExpiryDays === null ? "" : String(program.rewardExpiryDays),
              terms: program.terms,
            }}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Offers"
          description="Open to every member while they run. Offers sent to specific customers belong to their campaign."
          action={
            <Dialog
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  New offer
                </>
              }
              triggerVariant="primary"
              triggerSize="sm"
              title="New offer"
              description="Applied at the next tap for every member, up to the limit you set."
              size="lg"
            >
              <CreateOfferForm
                defaultStart={defaultStart}
                timeZoneLabel={`Your local time (${business.timezone.replace(/_/g, " ")}).`}
              />
            </Dialog>
          }
        />
        {offers.length === 0 ? (
          <EmptyState
            icon={<Tag aria-hidden="true" />}
            title="No offers yet"
            description="Try double stamps for a slow afternoon, or a free add-on for a new menu item."
          />
        ) : (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {[...open, ...ended.slice(0, 10)].map((row) => (
              <OfferItem key={row.offer.id} row={row} timeZone={business.timezone} />
            ))}
          </ul>
        )}
        {ended.length > 10 ? (
          <CardBody className="border-t border-line">
            <p className="text-[13px] text-muted">Showing the 10 most recent ended offers of {ended.length}.</p>
          </CardBody>
        ) : null}
      </Card>
    </>
  );
}

function OfferItem({ row, timeZone }: { row: OfferRow; timeZone: string }) {
  const { offer, status, used } = row;
  const badge = STATUS_BADGE[status];
  const detail =
    offer.kind === "bonus_stamps"
      ? `+${offer.value} ${offer.value === 1 ? "stamp" : "stamps"}`
      : offer.kind === "percent_off"
        ? `${offer.value}% off`
        : OFFER_KIND_LABELS[offer.kind];
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3.5">
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
          {offer.title}
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <Badge tone="neutral">{detail}</Badge>
        </p>
        <p className="mt-0.5 text-[13px] text-ink-2">{offer.description}</p>
        <p className="mt-0.5 text-[13px] text-muted">
          {status === "scheduled" ? "Starts" : "Started"} {formatDateTime(offer.startsAt, timeZone)}
          {offer.endsAt
            ? ` · ${status === "ended" ? "ended" : "ends"} ${formatDateTime(offer.endsAt, timeZone)}`
            : " · no end date"}{" "}
          · used {used.toLocaleString("en-CA")} {used === 1 ? "time" : "times"} · {offer.limitPerCard} per customer
        </p>
      </div>
      {status !== "ended" ? (
        <form action={endOfferAction}>
          <input type="hidden" name="offerId" value={offer.id} />
          <SubmitButton variant="danger" size="sm" pendingLabel="Ending…">
            End now
          </SubmitButton>
        </form>
      ) : null}
      {used === 0 ? (
        <form action={deleteOfferAction}>
          <input type="hidden" name="offerId" value={offer.id} />
          <SubmitButton variant="ghost" size="sm" pendingLabel="Deleting…" className="text-bad">
            Delete
          </SubmitButton>
        </form>
      ) : null}
    </li>
  );
}
