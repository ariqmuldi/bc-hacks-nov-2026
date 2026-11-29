import { LoaderCircle, RefreshCw, X } from "lucide-react";
import { Card, Eyebrow } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Competitor } from "@/lib/db/schema";
import { compact, timeAgo } from "@/lib/utils";
import { refreshAccounts, removeAccount } from "../actions";
import { AddAccountForm } from "./add-account-form";

const MAX_ACCOUNTS = 10;

type Props = { accounts: Competitor[]; refreshing: boolean; now: Date };

/** The accounts on the radar, with their size, their median and whether Instagram returned anything. */
export function TrackedAccounts({ accounts, refreshing, now }: Props) {
  return (
    <Card className="flex flex-col gap-5 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>Tracked accounts</Eyebrow>
          <p className="mt-1 font-mono text-sm text-ink-soft tabular-nums">
            {accounts.length} of {MAX_ACCOUNTS}
          </p>
        </div>
        {refreshing ? (
          <p className="inline-flex h-8 items-center gap-2 rounded-full bg-wash px-3 text-[13px] font-medium text-ink-soft" role="status">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            Refreshing
          </p>
        ) : accounts.length > 0 ? (
          <form action={refreshAccounts}>
            <SubmitButton variant="outline" size="sm" pendingLabel="Queuing…">
              <RefreshCw className="size-3.5" aria-hidden />
              Refresh now
            </SubmitButton>
          </form>
        ) : null}
      </div>

      {accounts.length > 0 ? (
        <ul className="-my-1 flex flex-col divide-y divide-line">
          {accounts.map((account) => (
            <li key={account.id} className="flex items-start gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink">@{account.igUsername}</p>
                <AccountStatus account={account} now={now} />
              </div>
              <form action={removeAccount}>
                <input type="hidden" name="competitorId" value={account.id} />
                <SubmitButton
                  variant="ghost"
                  size="sm"
                  className="w-8 px-0!"
                  aria-label={`Stop tracking @${account.igUsername}`}
                  pendingLabel={<span className="sr-only">Removing</span>}
                >
                  <X className="size-4" aria-hidden />
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      ) : null}

      {accounts.length < MAX_ACCOUNTS ? (
        <AddAccountForm />
      ) : (
        <p className="text-sm text-muted">You are tracking the maximum of 10. Remove one to add another.</p>
      )}

      <p className="border-t border-line pt-4 text-[13px] leading-relaxed text-muted">
        Three to ten accounts works best. Their overperforming posts are what tomorrow&apos;s ideas are built on.
      </p>
    </Card>
  );
}

function AccountStatus({ account, now }: { account: Competitor; now: Date }) {
  if (account.status === "unavailable") {
    return (
      <p className="mt-0.5 text-[13px] leading-snug text-coral-deep">
        {account.statusDetail ?? "Instagram returned nothing for this account."}
      </p>
    );
  }
  if (account.status === "pending") {
    return <p className="mt-0.5 text-[13px] text-muted">Waiting for its first refresh</p>;
  }
  return (
    <>
      <p className="mt-0.5 font-mono text-xs text-muted tabular-nums">
        {account.followers === null ? "Followers hidden" : `${compact(account.followers)} followers`} · median{" "}
        {compact(account.medianViews)} views
      </p>
      <p className="mt-0.5 text-xs text-muted">
        {account.statusDetail ? `${account.statusDetail} ` : ""}
        {account.lastFetchedAt ? `Checked ${timeAgo(account.lastFetchedAt, now)}` : ""}
      </p>
    </>
  );
}
