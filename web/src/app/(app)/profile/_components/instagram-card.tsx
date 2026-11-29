import { LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Creator } from "@/lib/db/schema";
import { compact } from "@/lib/utils";
import { reimportReels } from "../actions";

type Props = {
  creator: Creator;
  /** Whether this server has a Meta app, so a real account can be connected. */
  canConnect: boolean;
  importing: boolean;
};

export function InstagramCard({ creator, canConnect, importing }: Props) {
  const live = creator.igMode === "live";
  const connected = creator.igMode !== "none" && Boolean(creator.igUsername);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 truncate text-lg font-medium text-ink">
          {connected ? `@${creator.igUsername}` : "No account connected"}
        </p>
        {connected ? <Badge tone={live ? "dark" : "outline"}>{live ? "Live" : "Simulated"}</Badge> : null}
      </div>

      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Followers</dt>
          <dd className="mt-0.5 font-mono text-xl text-ink tabular-nums">{compact(creator.igFollowers)}</dd>
        </div>
        <div>
          <dt className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Median views</dt>
          <dd className="mt-0.5 font-mono text-xl text-ink tabular-nums">{compact(creator.medianViews)}</dd>
        </div>
      </dl>
      <p className="-mt-2 text-[13px] leading-snug text-muted">
        The median is taken from your last 30 reels on the main feed. Every reel is scored against it.
      </p>

      {!live ? (
        <Notice>
          This is a simulated account. Its reels, the trial posts and their insights are made up, so the whole
          loop can be tried without posting anything.
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {importing ? (
          <p className="inline-flex h-10 items-center gap-2 rounded-full bg-wash px-4 text-sm font-medium text-ink-soft" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Importing your last 50 reels
          </p>
        ) : (
          <form action={reimportReels}>
            <SubmitButton variant="outline" pendingLabel="Queuing…" disabled={!connected}>
              Re-import reels
            </SubmitButton>
          </form>
        )}
        {canConnect ? (
          // A plain anchor on purpose: /auth/instagram is a route handler that redirects to Facebook Login.
          <a href="/auth/instagram" className={buttonClass(live ? "ghost" : "primary")}>
            {live ? "Reconnect Instagram" : "Connect a real account"}
          </a>
        ) : null}
      </div>

      {!canConnect ? (
        <p className="text-[13px] leading-snug text-muted">
          To connect a real account, add <code className="font-mono text-ink-soft">META_APP_ID</code> and{" "}
          <code className="font-mono text-ink-soft">META_APP_SECRET</code> to{" "}
          <code className="font-mono text-ink-soft">.env.local</code> and restart the server. The account must be
          a Business or Creator account linked to a Facebook Page.
        </p>
      ) : null}
    </div>
  );
}
