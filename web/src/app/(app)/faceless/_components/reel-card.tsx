import { LoaderCircle, Music } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { VideoPreview } from "@/components/video-preview";
import type { Project, Variant } from "@/lib/db/schema";
import { METRIC_LABELS } from "@/lib/engine/scoring";
import type { TestView } from "@/lib/services/tests";
import { appUrl } from "@/lib/storage";
import { cn, compact, percent, plural, shortDate } from "@/lib/utils";
import { FACELESS_LABELS, type CutPlan } from "@/types/domain";
import { approveFaceless, discardFaceless, setWordingRemoved } from "../actions";

type Tone = "neutral" | "lime" | "coral" | "sky" | "dark" | "outline";
type Track = Extract<CutPlan["music"], { source: "instagram_audio" }>;

type Props = {
  project: Project;
  variants: Variant[];
  /** Present once the reel has been posted for testing. */
  view: TestView | null;
  /** Instagram is simulated for this account, so nothing is really published. */
  simulated: boolean;
  /** This is the reel a notification pointed at. */
  highlighted: boolean;
};

/** The on-screen text of one wording, in the order it appears. */
function wordingOf(project: Project, variant: Variant): string {
  const lines = project.facelessSpec?.lines[variant.ordinal - 1];
  if (lines?.length) return lines.join(" / ");
  return variant.cutPlan.overlays.map((overlay) => overlay.text).join(" / ");
}

function isWaiting(variant: Variant): boolean {
  return variant.status === "planned" || variant.status === "rendering";
}

function winnerOf(view: TestView | null) {
  if (!view?.test.winnerVariantId) return null;
  return view.rows.find((row) => row.variant.id === view.test.winnerVariantId) ?? null;
}

/** Where the reel is in its life, as a badge and one plain sentence. */
function stageOf(project: Project, variants: Variant[], view: TestView | null): {
  badge: { text: string; tone: Tone };
  line: string;
  problem?: string;
} {
  const waiting = variants.filter(isWaiting).length;
  const ready = variants.filter((variant) => variant.status === "ready").length;
  const flagged = variants.filter((variant) => variant.status === "flagged").length;

  if (project.status === "review") {
    return {
      badge: { text: "Needs approval", tone: "dark" },
      line:
        ready > 0
          ? `${plural(ready, "wording")} ready${flagged ? `, ${flagged} flagged by QA` : ""}. Nothing is posted until you approve.`
          : "No wording is ready to post. Put one back, or discard this reel.",
    };
  }

  if (project.status === "testing") {
    const badge = { text: "Testing", tone: "sky" as const };
    if (!view || view.test.status === "posting") return { badge, line: "Posting the wordings as trial reels." };
    if (view.test.status === "failed") {
      return {
        badge: { text: "Not posted", tone: "coral" },
        line: "The trial reels could not be posted.",
        problem: view.test.error ?? undefined,
      };
    }
    const leader = view.rows[0];
    if (view.hours === null || !leader?.latest) {
      return { badge, line: "Posted as trial reels. The first numbers arrive at the 1 hour check-in." };
    }
    return {
      badge,
      line: `Wording ${leader.variant.ordinal} is leading at the ${view.hours} hour check-in, with ${compact(leader.latest.views)} views.`,
    };
  }

  if (project.status === "decided" || project.status === "pushed") {
    const winner = winnerOf(view) ?? view?.rows[0] ?? null;
    const name = winner ? `Wording ${winner.variant.ordinal}` : "One wording";
    if (project.status === "pushed") {
      return {
        badge: { text: "Shared", tone: "outline" },
        line: `${name} won and has been shared with your followers.`,
      };
    }
    const metric = view ? METRIC_LABELS[view.test.metric].toLowerCase() : "score";
    const reason = view?.test.decidedReason ?? `It led on ${metric}.`;
    return {
      badge: { text: "Winner picked", tone: "lime" },
      line: `${name} won. ${reason} It stays a trial reel until you share it.`,
    };
  }

  return {
    badge: { text: "Rendering", tone: "neutral" },
    line:
      waiting > 0
        ? `${variants.length - waiting} of ${plural(variants.length, "wording")} rendered.`
        : "Finishing up.",
  };
}

function tileBadge(project: Project, variant: Variant, view: TestView | null): { text: string; tone: Tone } | null {
  if (variant.status === "removed") return { text: "Removed", tone: "neutral" };
  if (variant.status === "flagged") return { text: "Failed QA", tone: "coral" };
  if (view?.test.winnerVariantId === variant.id) return { text: "Winner", tone: "lime" };
  const leader = view?.rows[0];
  if (project.status === "testing" && leader?.latest && leader.variant.id === variant.id) {
    return { text: "Leading", tone: "dark" };
  }
  return null;
}

/** One faceless reel in the queue: its wordings, where it is, and what it needs from the creator. */
export function ReelCard({ project, variants, view, simulated, highlighted }: Props) {
  const stage = stageOf(project, variants, view);
  const inReview = project.status === "review";
  const posted = project.status === "testing" || project.status === "decided" || project.status === "pushed";
  const ready = variants.filter((variant) => variant.status === "ready").length;
  const format = project.facelessSpec?.format;
  const track = variants
    .map((variant) => variant.cutPlan.music)
    .find((music): music is Track => music.source === "instagram_audio");

  return (
    <Card id={project.id} className={cn("scroll-mt-24", highlighted && "ring-2 ring-ink")}>
      <CardBody className="flex flex-col gap-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-lg leading-snug font-medium text-ink">{project.title}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
              {format ? <span>{FACELESS_LABELS[format]}</span> : null}
              {project.topic ? <span>· {project.topic}</span> : null}
              <span>· {shortDate(project.createdAt)}</span>
            </p>
          </div>
          <Badge tone={stage.badge.tone} className="self-start">
            {stage.badge.text}
          </Badge>
        </header>

        <p className="text-[15px] leading-relaxed text-ink-soft">{stage.line}</p>
        {stage.problem ? (
          <p className="rounded-xl border border-coral/30 bg-coral-wash px-4 py-3 text-sm leading-relaxed text-coral-deep">
            {stage.problem}
          </p>
        ) : null}

        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:max-w-2xl">
          {variants.map((variant) => {
            const badge = tileBadge(project, variant, view);
            const waiting = isWaiting(variant);
            const removed = variant.status === "removed";
            const row = view?.rows.find((entry) => entry.variant.id === variant.id);
            const qaProblem =
              variant.status === "flagged"
                ? (variant.error ??
                  variant.qa?.checks
                    .filter((check) => !check.ok)
                    .map((check) => check.detail)
                    .join(". "))
                : null;
            return (
              <li key={variant.id} className="flex flex-col gap-2">
                <div className={cn("relative", removed && "opacity-45")}>
                  <VideoPreview
                    src={appUrl(variant.renderKey)}
                    poster={appUrl(variant.thumbKey)}
                    label={`wording ${variant.ordinal} of ${project.title}`}
                  />
                  {waiting ? (
                    <div className="pointer-events-none absolute inset-0 grid place-items-center text-paper/80">
                      <span className="flex flex-col items-center gap-2 text-xs">
                        <LoaderCircle className="size-5 animate-spin" aria-hidden />
                        Rendering
                      </span>
                    </div>
                  ) : null}
                  {badge ? (
                    <Badge tone={badge.tone} className="pointer-events-none absolute top-2 left-2 shadow-sm">
                      {badge.text}
                    </Badge>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1">
                  <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
                    Wording {variant.ordinal}
                  </p>
                  <p className={cn("text-[13px] leading-snug text-ink-soft", removed && "line-through")}>
                    {wordingOf(project, variant)}
                  </p>
                  {row?.latest ? (
                    <p className="font-mono text-xs text-muted tabular-nums">
                      {compact(row.latest.views)} views · {percent(row.latest.skipRate)} skipped
                    </p>
                  ) : null}
                  {qaProblem ? <p className="text-xs leading-snug text-coral-deep">{qaProblem}</p> : null}
                </div>
                {inReview && !waiting ? (
                  <form action={setWordingRemoved.bind(null, variant.id, !removed)}>
                    <SubmitButton
                      variant="ghost"
                      size="sm"
                      className="-ml-3"
                      aria-label={
                        removed
                          ? `Put wording ${variant.ordinal} back`
                          : `Remove wording ${variant.ordinal} from this batch`
                      }
                    >
                      {removed ? "Put back" : "Remove"}
                    </SubmitButton>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>

        {track ? (
          <p className="flex items-start gap-2 text-[13px] leading-snug text-muted">
            <Music className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Track: <span className="text-ink-soft">{track.title}</span>. Instagram adds it when the reel is
              published, so these previews are silent.
            </span>
          </p>
        ) : null}

        {inReview ? (
          <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <form action={approveFaceless.bind(null, project.id)}>
                <SubmitButton disabled={ready === 0} pendingLabel="Posting…">
                  Approve and post
                </SubmitButton>
              </form>
              <form action={discardFaceless.bind(null, project.id)}>
                <SubmitButton variant="ghost" pendingLabel="Discarding…">
                  Discard
                </SubmitButton>
              </form>
            </div>
            <p className="text-[13px] leading-snug text-muted">
              {simulated
                ? "Instagram is simulated here, so nothing is really published."
                : "Posts as trial reels, shown to people who don't follow you."}
            </p>
          </div>
        ) : null}

        {posted ? (
          <div className="border-t border-line pt-4">
            <ButtonLink href={`/projects/${project.id}/test`} variant="outline" size="sm">
              {project.status === "decided" ? "Open the test to share the winner" : "Open the test"}
            </ButtonLink>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
