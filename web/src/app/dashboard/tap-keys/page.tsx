import { ExternalLink, MonitorSmartphone, Nfc, Pencil, Plus, ShieldCheck, ShieldOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { QrCode } from "@/components/qr-code";
import { Badge, Card, CardBody, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { MoreMenu } from "@/components/ui/more-menu";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { can } from "@/lib/domain/roles";
import { getBaseUrl } from "@/lib/request";
import { listStaff, listTapKeys } from "@/lib/services/staff";
import type { TapKeyRow } from "@/lib/services/staff";
import { formatRelative } from "@/lib/time";
import { deleteTapKeyAction, toggleTapKeyAction } from "./actions";
import { AssignStaffSelect, CreateTapKeyForm, RenameTapKeyForm } from "./_components/tap-key-forms";

export const metadata: Metadata = { title: "Tap keys" };

const FACTORY_KEY = "0".repeat(32);

export default function TapKeysPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TapKeys />
    </Suspense>
  );
}

async function TapKeys() {
  const { business, role } = await requireBusiness();
  const editable = can(role, "tapKeys");
  const db = await getDb();
  const now = new Date();
  const keys = await listTapKeys(db, business.id);
  const staff = (await listStaff(db, business.id)).filter((member) => member.active);
  const baseUrl = await getBaseUrl();
  const staffOptions = staff.map((member) => ({ id: member.id, name: member.name }));

  return (
    <>
      <PageHeader
        title="Tap keys"
        actions={
          <>
            {editable ? (
              <Dialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Add tap key
                  </>
                }
                triggerVariant="primary"
                title="Add a tap key"
              >
                <CreateTapKeyForm />
              </Dialog>
            ) : null}
          </>
        }
      />

      <details className="rounded-2xl bg-surface/75 shadow-card">
        <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-ink">How secure is each type?</summary>
        <div className="flex flex-col gap-1.5 border-t border-line px-5 py-4 text-[13px] text-ink-2">
          <p>
            <strong>Counter display:</strong> a new QR code after every scan.
          </p>
          <p>
            <strong>Secure tag:</strong> a new code on every tap; copies are refused.
          </p>
          <p>
            <strong>Plain sticker:</strong> its link can be copied. Switch it off if lost.
          </p>
        </div>
      </details>

      {keys.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Nfc aria-hidden="true" />}
            title="No tap keys yet"
            description={editable ? undefined : "Only an owner can add tap keys."}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {keys.map((tapKey) => (
            <li key={tapKey.id}>
              <TapKeyCard tapKey={tapKey} baseUrl={baseUrl} now={now} staff={staffOptions} editable={editable} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type CardProps = {
  tapKey: TapKeyRow;
  baseUrl: string;
  now: Date;
  staff: Array<{ id: string; name: string }>;
  /** False for managers: only an owner can change tap keys. */
  editable: boolean;
};

function TapKeyCard({ tapKey, baseUrl, now, staff, editable }: CardProps) {
  const secure = tapKey.mode === "secure";
  const tagUrl = `${baseUrl}/t/${tapKey.publicId}`;
  const secureUrl = `${tagUrl}?e=${"0".repeat(32)}&c=${"0".repeat(16)}`;
  const factoryKeys = tapKey.sdmMetaKey === FACTORY_KEY && tapKey.sdmFileKey === FACTORY_KEY;

  return (
    <Card as="article" className={tapKey.active ? undefined : "opacity-75"}>
      <CardBody className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">{tapKey.name}</h2>
              <Badge tone={secure ? "good" : "neutral"}>
                {secure ? <ShieldCheck aria-hidden="true" /> : null}
                {secure ? "Secure tag" : "Plain sticker"}
              </Badge>
              <Badge tone={tapKey.active ? "good" : "bad"}>{tapKey.active ? "Active" : "Switched off"}</Badge>
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {tapKey.tapCount.toLocaleString("en-CA")} {tapKey.tapCount === 1 ? "tap" : "taps"} ·{" "}
              {tapKey.lastUsedAt ? `last used ${formatRelative(tapKey.lastUsedAt, now)}` : "not used yet"}
              {tapKey.staffName ? ` · carried by ${tapKey.staffName}` : ""}
            </p>
          </div>
          {editable ? (
            <div className="flex flex-wrap items-center gap-2">
              <form action={toggleTapKeyAction}>
                <input type="hidden" name="tapKeyId" value={tapKey.id} />
                <input type="hidden" name="active" value={tapKey.active ? "false" : "true"} />
                <SubmitButton variant={tapKey.active ? "danger" : "secondary"} size="sm" pendingLabel="Saving…">
                  {tapKey.active ? <ShieldOff aria-hidden="true" /> : null}
                  {tapKey.active ? "Switch off" : "Switch back on"}
                </SubmitButton>
              </form>
              <MoreMenu label={`More actions for ${tapKey.name}`} size="sm">
                <Dialog
                  trigger={
                    <>
                      <Pencil aria-hidden="true" />
                      Rename
                    </>
                  }
                  triggerSize="sm"
                  triggerVariant="ghost"
                  title="Rename tap key"
                >
                  <RenameTapKeyForm tapKeyId={tapKey.id} name={tapKey.name} />
                </Dialog>
                {tapKey.tapCount === 0 ? (
                  <form action={deleteTapKeyAction}>
                    <input type="hidden" name="tapKeyId" value={tapKey.id} />
                    <SubmitButton variant="ghost" size="sm" pendingLabel="Deleting…" className="text-bad">
                      Delete
                    </SubmitButton>
                  </form>
                ) : null}
              </MoreMenu>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {editable ? <AssignStaffSelect tapKeyId={tapKey.id} staffId={tapKey.staffId} staff={staff} /> : null}
          <Link
            href={`/counter/${tapKey.publicId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-brand-ink hover:bg-sunken pointer-coarse:h-11"
          >
            <MonitorSmartphone className="size-4" aria-hidden="true" />
            Open counter display
            <ExternalLink className="size-3 text-muted" aria-hidden="true" />
          </Link>
        </div>

        <details className="group rounded-xl border border-line">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-ink-2 hover:bg-sunken">
            {secure ? "Tag link and programming notes" : "Tag link and test code"}
          </summary>
          <div className="flex flex-col gap-4 border-t border-line p-4">
            {secure ? (
              <div className="flex flex-col gap-3 text-[13px] text-ink-2">
                <div>
                  <p className="font-medium text-ink">1. Write this link to the tag</p>
                  <p className="mt-1 rounded-lg bg-sunken p-2 font-mono text-xs break-all">{secureUrl}</p>
                </div>
                <div>
                  <p className="font-medium text-ink">2. Turn on SDM</p>
                  <p className="mt-1">
                    Encrypted PICC data over the zeros after <code className="font-mono">e=</code>, CMAC over the zeros
                    after <code className="font-mono">c=</code>.
                  </p>
                </div>
                <div>
                  <p className="font-medium text-ink">3. Load these keys</p>
                  <dl className="mt-1 grid gap-1 sm:grid-cols-[11rem_1fr]">
                    <dt className="text-muted">SDM meta read key</dt>
                    <dd className="font-mono text-xs break-all">{tapKey.sdmMetaKey ?? "not set"}</dd>
                    <dt className="text-muted">SDM file read key</dt>
                    <dd className="font-mono text-xs break-all">{tapKey.sdmFileKey ?? "not set"}</dd>
                  </dl>
                  {factoryKeys ? (
                    <p className="mt-2 rounded-lg border border-warn/30 bg-warn-soft p-2 text-warn">
                      Factory-default keys: anyone can forge taps. Use a new key for real tags.
                    </p>
                  ) : (
                    <p className="mt-2 text-muted">Keep these secret.</p>
                  )}
                </div>
                {tapKey.tagUid ? (
                  <p className="text-muted">
                    Linked to tag {tapKey.tagUid} (counter {tapKey.lastCounter}).
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="grid items-start gap-4 sm:grid-cols-[9rem_1fr]">
                <div className="overflow-hidden rounded-xl border border-line p-1.5">
                  <QrCode value={tagUrl} label={`Test code for ${tapKey.name}`} />
                </div>
                <div className="flex flex-col gap-2 text-[13px] text-ink-2">
                  <p className="font-medium text-ink">Write this link to the NFC sticker</p>
                  <p className="rounded-lg bg-sunken p-2 font-mono text-xs break-all">{tagUrl}</p>
                  <p className="text-warn">Anyone with this link can stamp. Keep it private.</p>
                </div>
              </div>
            )}
          </div>
        </details>
      </CardBody>
    </Card>
  );
}
