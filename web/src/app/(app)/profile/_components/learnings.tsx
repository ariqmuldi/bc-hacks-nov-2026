import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { shortDate } from "@/lib/utils";
import type { ProfileLearning } from "@/types/domain";

const KINDS: Record<ProfileLearning["kind"], { label: string; tone: "dark" | "outline" | "neutral" }> = {
  test_result: { label: "Test result", tone: "dark" },
  idea_dismissed: { label: "Idea passed on", tone: "outline" },
  edit: { label: "Edit", tone: "neutral" },
};

const SHOWN = 20;

type Props = { learnings: ProfileLearning[] };

/** The record of what tests and dismissed ideas have written back to the profile, newest first. */
export function Learnings({ learnings }: Props) {
  if (learnings.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm leading-relaxed text-muted">
        Nothing yet. Finish a test or pass on an idea and what it showed is written here, then used for the
        next ideas and scripts.
      </p>
    );
  }
  const newestFirst = [...learnings].reverse();
  return (
    <>
      <ol className="flex flex-col divide-y divide-line">
        {newestFirst.slice(0, SHOWN).map((learning, index) => {
          const kind = KINDS[learning.kind] ?? KINDS.edit;
          const when = new Date(learning.at);
          return (
            <li key={`${learning.at}-${index}`} className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={kind.tone}>{kind.label}</Badge>
                {Number.isNaN(when.getTime()) ? null : (
                  <time dateTime={learning.at} className="font-mono text-xs text-muted">
                    {shortDate(when)}
                  </time>
                )}
                {learning.projectId ? (
                  <Link
                    href={`/projects/${learning.projectId}/test`}
                    className="ml-auto text-[13px] font-medium text-ink-soft hover:text-ink hover:underline"
                  >
                    See the test
                  </Link>
                ) : null}
              </div>
              <p className="text-[15px] leading-relaxed text-ink-soft">{learning.text}</p>
            </li>
          );
        })}
      </ol>
      {newestFirst.length > SHOWN ? (
        <p className="mt-3 text-[13px] text-muted">
          Showing the latest {SHOWN} of {newestFirst.length}.
        </p>
      ) : null}
    </>
  );
}
