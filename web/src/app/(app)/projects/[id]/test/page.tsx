import type { Metadata } from "next";
import { Suspense } from "react";
import { Check, CircleAlert, ExternalLink, FastForward, LoaderCircle, Trophy } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { ReelPoster } from "@/components/reel-poster";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { METRIC_LABELS } from "@/lib/engine/scoring";
import { axisResults, describeWin, testView, type TestRow, type TestView } from "@/lib/services/tests";
import { appUrl } from "@/lib/storage";
import { cn, compact, percent, plural, seconds } from "@/lib/utils";
import { AXIS_LABELS, type PrimaryMetric } from "@/types/domain";
import { confirmPushed, skipAhead, switchMetric } from "../../actions";
import { loadProject } from "../_components/load";

export const metadata: Metadata = { title: "Test" };

export default function TestPage({ params }: PageProps<"/projects/[id]/test">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <TestScreen params={params} />
    </Suspense>
  );
}

const METRICS: PrimaryMetric[] = ["score", "views", "shares", "saves"];

function formatValue(metric: PrimaryMetric, value: number): string {
  return metric === "score" ? value.toFixed(0) : compact(value);
}

function Bar({ share, winner }: { share: number; winner: boolean }) {
  return (
    <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-1.5 w-full overflow-hidden rounded-full bg-wash" aria-hidden>
      <rect height="6" width={Math.max(1, Math.min(100, share * 100))} className={winner ? "fill-lime-deep" : "fill-ink/70"} />
    </svg>
  );
}

function Checkpoints({ view }: { view: TestView }) {
  const now = view.asOf.getTime();
  const next = view.checkpoints.find((checkpoint) => !checkpoint.done);
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Check-ins">
      {view.checkpoints.map((checkpoint) => {
        const isNext = next?.hours === checkpoint.hours && view.test.status !== "posting";
        const wait = checkpoint.dueAt ? Math.max(0, checkpoint.dueAt.getTime() - now) : null;
        return (
          <li
            key={checkpoint.hours}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs",
              checkpoint.done ? "border-ink bg-ink text-paper" : isNext ? "border-ink text-ink" : "border-line text-muted",
            )}
          >
            {checkpoint.done ? <Check className="size-3" strokeWidth={3} aria-hidden /> : null}
            {isNext ? <LoaderCircle className="size-3 animate-spin" aria-hidden /> : null}
            {checkpoint.hours}h
            {isNext && wait !== null ? (
              <span className="text-muted">
                {view.test.simulated
                  ? `in ${Math.ceil(wait / 1000)}s`
                  : wait > 90 * 60_000
                    ? `in ${Math.round(wait / 3_600_000)}h`
                    : `in ${Math.max(1, Math.round(wait / 60_000))}m`}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Row({ row, view, top }: { row: TestRow; view: TestView; top: number }) {
  const winner = row.variant.id === view.test.winnerVariantId;
  const latest = row.latest;
  return (
    <tr className={cn("border-t border-line align-middle", winner && "bg-lime-wash")}>
      <td className="py-2.5 pr-2 pl-3 font-mono text-sm text-muted">{latest ? row.place : "–"}</td>
      <td className="py-2.5 pr-3">
        <div className="flex items-center gap-3">
          <ReelPoster
            src={appUrl(row.variant.thumbKey)}
            alt=""
            seed={row.variant.ordinal}
            className="w-9 shrink-0 rounded-md"
          />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
              {winner ? <Trophy className="size-3.5 shrink-0 text-lime-deep" aria-label="Winner" /> : null}
              <span className="truncate">
                {row.variant.ordinal}. {row.variant.label}
              </span>
            </p>
            <p className="truncate text-xs text-muted">
              {row.variant.changedAxis
                ? `Changes the ${AXIS_LABELS[row.variant.changedAxis as keyof typeof AXIS_LABELS].toLowerCase()}`
                : row.variant.ordinal === 1
                  ? "The reference cut"
                  : "A combination"}
            </p>
          </div>
        </div>
      </td>
      <td className="w-36 py-2.5 pr-4">
        {latest ? (
          <div className="flex flex-col gap-1">
            <span className="font-mono text-sm tabular-nums text-ink">{formatValue(view.test.metric, row.value)}</span>
            <Bar share={top > 0 ? row.value / top : 0} winner={winner} />
          </div>
        ) : (
          <span className="text-xs text-muted">Waiting</span>
        )}
      </td>
      {[
        latest ? compact(latest.views) : "–",
        latest ? compact(latest.reach) : "–",
        latest ? percent(latest.skipRate) : "–",
        latest ? seconds(latest.watchTime) : "–",
        latest ? compact(latest.likes) : "–",
        latest ? compact(latest.comments) : "–",
        latest ? compact(latest.shares) : "–",
        latest ? compact(latest.saves) : "–",
      ].map((value, index) => (
        <td key={index} className="py-2.5 pr-4 text-right font-mono text-sm tabular-nums text-ink-soft">
          {value}
        </td>
      ))}
    </tr>
  );
}

async function TestScreen({ params }: Pick<PageProps<"/projects/[id]/test">, "params">) {
  const { creator, project } = await loadProject(params);
  const view = await testView(project);
  if (!view) {
    return (
      <EmptyState
        title="No test yet"
        action={<ButtonLink href={`/projects/${project.id}/variants`}>Go to the variants</ButtonLink>}
      >
        Approve the variants and they post as trial reels. Results arrive at 1, 6, 24 and 48 hours, and a
        winner is called at 24 hours, or sooner if one variant is far ahead.
      </EmptyState>
    );
  }

  const { test } = view;
  const live = test.status === "posting" || test.status === "running" || view.checkpoints.some((checkpoint) => !checkpoint.done);
  const winner = view.rows.find((row) => row.variant.id === test.winnerVariantId);
  const top = Math.max(0, ...view.rows.map((row) => row.value));
  const results = axisResults(view, project.script);
  const hasNumbers = view.rows.some((row) => row.latest);
  const pendingCheckpoint = view.checkpoints.some((checkpoint) => !checkpoint.done);

  return (
    <div className="flex flex-col gap-6">
      <LiveRefresh active={live && test.status !== "failed"} intervalMs={test.simulated ? 1000 : 30_000} />

      {test.simulated ? (
        <Notice className="flex flex-wrap items-center justify-between gap-3">
          <span>
            Instagram is simulated for this account, so nothing was really posted and these numbers are
            generated. One test hour takes {(test.hourMs / 1000).toFixed(1)} seconds.
          </span>
          {pendingCheckpoint && test.status !== "posting" && test.status !== "failed" ? (
            <form action={skipAhead.bind(null, test.id)}>
              <SubmitButton variant="outline" size="sm">
                <FastForward className="size-3.5" aria-hidden />
                Skip to the next check-in
              </SubmitButton>
            </form>
          ) : null}
        </Notice>
      ) : null}

      {test.status === "failed" ? (
        <Notice tone="warn" className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>The trial reels couldn&apos;t be posted: {test.error ?? "unknown error"}</span>
        </Notice>
      ) : null}

      {winner && (test.status === "decided" || test.status === "pushed") ? (
        <Card className="flex flex-col gap-5 border-lime-deep/30 bg-lime p-5 sm:flex-row sm:items-center">
          <ReelPoster
            src={appUrl(winner.variant.thumbKey)}
            alt={`Variant ${winner.variant.ordinal}`}
            seed={winner.variant.ordinal}
            className="w-24 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="font-display text-3xl leading-[1.05] tracking-tight text-ink sm:text-4xl">
              Variant {winner.variant.ordinal} won.
              {test.status === "decided" ? " Tap to share to your followers." : " It has been shared."}
            </p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink/80">
              {test.decidedReason} In short: {describeWin(view, project.script)}
            </p>
            {test.status === "decided" ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {winner.post.permalink ? (
                  <ButtonLink href={winner.post.permalink} external>
                    Open in Instagram
                    <ExternalLink className="size-4" aria-hidden />
                  </ButtonLink>
                ) : null}
                <form action={confirmPushed.bind(null, test.id)}>
                  <SubmitButton variant={winner.post.permalink ? "outline" : "primary"}>
                    {test.simulated ? "Mark as shared" : "I've shared it"}
                  </SubmitButton>
                </form>
                <p className="basis-full text-sm text-ink/70">
                  {test.simulated
                    ? "On a real account this button opens the reel in Instagram, where you tap Share to followers."
                    : "Meta's API can post a trial reel but can't graduate one, so the last step is one tap in the Instagram app."}
                </p>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2">
            <Eyebrow>
              {test.status === "posting"
                ? "Posting the trial reels"
                : test.status === "running"
                  ? "Collecting results"
                  : test.status === "failed"
                    ? "Not posted"
                    : `Decided at ${test.decidedAtHours ?? 24} hours`}
            </Eyebrow>
            <Checkpoints view={view} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Judge the test on">
            <span className="mr-1 text-xs text-muted">Judge on</span>
            {METRICS.map((metric) => (
              <form key={metric} action={switchMetric.bind(null, test.id, metric)}>
                <button
                  type="submit"
                  aria-pressed={test.metric === metric}
                  disabled={test.status === "pushed"}
                  className={cn(
                    "rounded-full border px-3 py-1 text-sm font-medium transition-colors disabled:opacity-50",
                    test.metric === metric ? "border-ink bg-ink text-paper" : "border-line text-ink-soft hover:border-ink",
                  )}
                >
                  {METRIC_LABELS[metric]}
                </button>
              </form>
            ))}
          </div>
        </div>
        {test.metric === "score" ? (
          <p className="text-sm text-muted">
            Score weights views and shares up and skip rate down, each measured against the best variant in
            this test.
          </p>
        ) : null}

        {test.status === "posting" ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Posting {plural(view.rows.length || 1, "variant")} within a short window, so time of day doesn&apos;t skew the result.
          </p>
        ) : null}

        {view.rows.length ? (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[46rem] border-collapse">
              <thead>
                <tr className="text-left font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                  <th className="py-2 pr-2 pl-5 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Variant</th>
                  <th className="py-2 pr-4 font-medium">{METRIC_LABELS[test.metric]}</th>
                  {["Views", "Reach", "Skip", "Watch", "Likes", "Comments", "Shares", "Saves"].map((label) => (
                    <th key={label} className="py-2 pr-4 text-right font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => (
                  <Row key={row.variant.id} row={row} view={view} top={top} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {!hasNumbers && test.status === "running" ? (
          <p className="text-sm text-muted">The first numbers arrive at the one hour check-in.</p>
        ) : null}
      </Card>

      {view.failedPosts.length ? (
        <Notice tone="warn">
          {plural(view.failedPosts.length, "variant")} couldn&apos;t be posted: {view.failedPosts[0].error}
        </Notice>
      ) : null}

      {results.length ? (
        <Card className="flex flex-col gap-4 p-5">
          <div>
            <Eyebrow>What each change did</Eyebrow>
            <p className="mt-1 text-sm text-muted">
              Every variant differs from the baseline in one way, so this is the effect of that one change
              on {METRIC_LABELS[test.metric].toLowerCase()}
              {view.hours ? ` at ${view.hours} hours` : ""}.
            </p>
          </div>
          <ul className="grid gap-x-8 gap-y-2.5 md:grid-cols-2">
            {results.map((result) => (
              <li key={result.variantId} className="flex items-center gap-3">
                <span className="w-24 shrink-0 font-mono text-[11px] tracking-wide text-muted uppercase">
                  {AXIS_LABELS[result.axis]}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{result.label}</span>
                <Badge tone={result.delta >= 0.05 ? "lime" : result.delta <= -0.05 ? "coral" : "neutral"} className="font-mono">
                  {result.delta >= 0 ? "+" : ""}
                  {Math.round(result.delta * 100)}%
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {test.status === "decided" || test.status === "pushed" ? (
        <p className="text-sm text-muted">
          This result has been written to your profile, so tomorrow&apos;s ideas and edits lean towards what
          won. {creator.igMode === "simulated" ? "" : "The 48 hour numbers are still collected for your analytics."}
        </p>
      ) : null}
    </div>
  );
}
