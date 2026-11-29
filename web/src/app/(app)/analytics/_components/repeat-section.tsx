import { Repeat2 } from "lucide-react";
import { ReelPoster } from "@/components/reel-poster";
import { Card, Eyebrow } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { repeatCandidates, type LibraryReel } from "@/lib/services/analytics";
import { compact, shortDate } from "@/lib/utils";
import { FORMAT_LABELS } from "@/types/domain";
import { repeatReel } from "../actions";
import { reelLine } from "./library-params";
import { MultipleBadge } from "./multiple-badge";

/** "Repeat this": reels at 2x the median or better, with a button to follow each one up. */
export async function RepeatSection() {
  const creator = await requireOnboardedCreator();
  const reels = await repeatCandidates(creator.id);

  if (reels.length === 0) {
    return (
      <EmptyState icon={<Repeat2 className="size-6" aria-hidden />} title="Nothing to repeat right now">
        Reels at 2x your median or better show up here, with a button to make a sequel or remake them with a
        new hook. Ones you have already followed up are left out.
      </EmptyState>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {reels.map((reel, index) => (
        <li key={reel.id} className="min-w-0">
          <RepeatCard reel={reel} seed={index} />
        </li>
      ))}
    </ul>
  );
}

function RepeatCard({ reel, seed }: { reel: LibraryReel; seed: number }) {
  const labels = [reel.topic, reel.format ? FORMAT_LABELS[reel.format] : null].filter(Boolean).join(" · ");
  return (
    <Card className="flex h-full gap-4 p-3">
      <ReelPoster src={reel.thumbnailUrl} alt="" seed={seed} className="w-24 shrink-0 self-start rounded-xl!">
        <MultipleBadge value={reel.multiple} className="absolute top-1.5 left-1.5" />
      </ReelPoster>
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-1 pr-1">
        {labels ? <Eyebrow className="truncate">{labels}</Eyebrow> : null}
        <p className="line-clamp-3 text-[15px] leading-snug font-medium text-ink">{reelLine(reel)}</p>
        <p className="font-mono text-xs text-muted tabular-nums">
          {compact(reel.views)} views · {shortDate(reel.postedAt)}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <form action={repeatReel}>
            <input type="hidden" name="reelId" value={reel.id} />
            <input type="hidden" name="mode" value="sequel" />
            <SubmitButton size="sm" pendingLabel="Starting…">
              Make a sequel
            </SubmitButton>
          </form>
          <form action={repeatReel}>
            <input type="hidden" name="reelId" value={reel.id} />
            <input type="hidden" name="mode" value="remake" />
            <SubmitButton size="sm" variant="outline" pendingLabel="Starting…">
              Remake with a new hook
            </SubmitButton>
          </form>
        </div>
      </div>
    </Card>
  );
}
