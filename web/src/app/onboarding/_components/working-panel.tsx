import type { ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";

type WorkingProps = {
  title: string;
  children: ReactNode;
  /** Shown when an earlier try failed and the job is being retried. */
  lastError?: string | null;
};

/** A step that is waiting on background work. Checks back by itself until the work is done. */
export function WorkingPanel({ title, children, lastError }: WorkingProps) {
  return (
    <Card className="flex flex-col gap-4 p-6" role="status">
      <LiveRefresh active />
      <div className="flex items-center gap-3">
        <LoaderCircle className="size-5 shrink-0 animate-spin text-ink" aria-hidden />
        <p className="text-base font-medium text-ink">{title}</p>
      </div>
      <div className="text-sm leading-relaxed text-muted">{children}</div>
      {lastError ? (
        <p className="rounded-xl bg-wash px-3 py-2 text-[13px] leading-snug text-ink-soft">
          The last try didn&apos;t work, so it is running again. ({lastError})
        </p>
      ) : null}
    </Card>
  );
}

type StuckProps = {
  title: string;
  children: ReactNode;
  lastError?: string | null;
  retry: () => Promise<void>;
  retryLabel: string;
  /** A second way out, such as picking another account. */
  secondary?: { action: () => Promise<void>; label: string };
};

/** A step whose background work has stopped without finishing. */
export function StuckPanel({ title, children, lastError, retry, retryLabel, secondary }: StuckProps) {
  return (
    <Card className="flex flex-col gap-4 p-6">
      <p className="text-base font-medium text-ink">{title}</p>
      <div className="text-sm leading-relaxed text-muted">{children}</div>
      {lastError ? <Notice tone="warn">{lastError}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <form action={retry}>
          <SubmitButton pendingLabel="Starting…">{retryLabel}</SubmitButton>
        </form>
        {secondary ? (
          <form action={secondary.action}>
            <SubmitButton variant="outline">{secondary.label}</SubmitButton>
          </form>
        ) : null}
      </div>
    </Card>
  );
}
