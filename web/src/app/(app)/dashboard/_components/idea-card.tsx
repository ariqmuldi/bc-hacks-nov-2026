import { ArrowRight, Bookmark, BookmarkCheck, ThumbsDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, Eyebrow } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import type { Idea } from "@/lib/db/schema";
import type { OutlierPost } from "@/lib/services/competitors";
import { DISMISS_REASONS } from "@/lib/services/ideas";
import { compact, multiple, truncate } from "@/lib/utils";
import { FORMAT_LABELS } from "@/types/domain";
import { notForMe, startProject, toggleSaved } from "../actions";

type Props = { idea: Idea; sources: OutlierPost[]; index: number };

export function IdeaCard({ idea, sources, index }: Props) {
  const saved = idea.status === "saved";
  const started = idea.status === "started";
  return (
    <Card className="flex animate-rise flex-col gap-5 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted">{String(index + 1).padStart(2, "0")}</span>
            <Badge tone="outline">{FORMAT_LABELS[idea.format]}</Badge>
            {idea.topic ? <Badge>{idea.topic}</Badge> : null}
          </div>
          <h3 className="font-display text-[1.7rem] leading-[1.1] tracking-tight text-ink">{idea.title}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{idea.angle}</p>
        </div>
      </div>

      <div className="rounded-xl bg-wash p-4">
        <Eyebrow className="mb-2">Why it should work</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-soft">{idea.why}</p>
        {sources.map((post) => (
          <div key={post.id} className="mt-3 flex items-start gap-3 border-t border-line-strong/50 pt-3">
            <Badge tone={post.outlierScore >= 3 ? "coral" : "dark"} className="mt-0.5 font-mono">
              {multiple(post.outlierScore)}
            </Badge>
            <p className="min-w-0 text-sm leading-snug text-ink-soft">
              <span className="font-medium text-ink">@{post.username}</span>{" "}
              <span className="text-muted">
                {compact(post.views)} views, against a usual {compact(post.accountMedian)}
              </span>
              <br />
              <span className="text-muted">&ldquo;{truncate(post.caption.split("\n")[0], 110)}&rdquo;</span>
            </p>
          </div>
        ))}
      </div>

      {idea.hooks.length ? (
        <div>
          <Eyebrow className="mb-2">Hook options</Eyebrow>
          <ol className="flex flex-col gap-1.5">
            {idea.hooks.map((hook, hookIndex) => (
              <li key={hook} className="flex gap-2.5 text-[15px] leading-snug text-ink">
                <span className="font-mono text-xs leading-5 text-muted">{hookIndex + 1}</span>
                {hook}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {started ? (
          <Badge tone="lime">Project started</Badge>
        ) : (
          <>
            <form action={startProject.bind(null, idea.id)}>
              <SubmitButton pendingLabel="Starting…">
                Start project
                <ArrowRight className="size-4" aria-hidden />
              </SubmitButton>
            </form>
            <form action={toggleSaved.bind(null, idea.id, !saved)}>
              <SubmitButton variant="outline">
                {saved ? <BookmarkCheck className="size-4" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
                {saved ? "Saved" : "Save"}
              </SubmitButton>
            </form>
            <details className="group relative ml-auto">
              <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-full px-3 text-sm font-medium text-muted transition-colors hover:bg-wash hover:text-ink [&::-webkit-details-marker]:hidden">
                <ThumbsDown className="size-4" aria-hidden />
                Not for me
              </summary>
              <div className="absolute right-0 bottom-12 z-10 w-56 rounded-2xl border border-line bg-surface p-2 shadow-lift">
                <p className="px-2 pt-1 pb-2 text-xs text-muted">Why not? One tap, and ideas get better.</p>
                {DISMISS_REASONS.map((reason) => (
                  <form key={reason} action={notForMe.bind(null, idea.id, reason)}>
                    <button
                      type="submit"
                      className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-ink hover:bg-wash"
                    >
                      {reason}
                    </button>
                  </form>
                ))}
              </div>
            </details>
          </>
        )}
      </div>
    </Card>
  );
}
