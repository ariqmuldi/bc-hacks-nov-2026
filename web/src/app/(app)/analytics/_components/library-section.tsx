import Link from "next/link";
import { ReelPoster } from "@/components/reel-poster";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, Stat } from "@/components/ui/misc";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { reelLibrary, type LibraryReel } from "@/lib/services/analytics";
import { cn, compact, percent, plural, seconds, shortDate } from "@/lib/utils";
import { FORMAT_LABELS, HOOK_TYPE_LABELS } from "@/types/domain";
import { LibraryFilters } from "./library-filters";
import { parseLibraryQuery, reelLine } from "./library-params";
import { MultipleBadge } from "./multiple-badge";

const MAX_ROWS = 120;

type Props = { searchParams: PageProps<"/analytics">["searchParams"] };

/** The reel library: every reel on the account, trial and main feed, against the creator's own median. */
export async function LibrarySection({ searchParams }: Props) {
  const creator = await requireOnboardedCreator();
  const query = parseLibraryQuery(await searchParams);
  const library = await reelLibrary(creator.id, query.filters);

  const ordered =
    query.sort === "top" ? [...library.reels].sort((a, b) => b.multiple - a.multiple) : library.reels;
  const shown = ordered.slice(0, MAX_ROWS);
  const standouts = library.reels.filter((reel) => reel.multiple >= 2).length;
  const fromTests = library.reels.filter((reel) => reel.fromTest).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-4">
        <Stat label="Your median" value={compact(library.median)} hint="Views, last 30 reels on your feed" />
        <Stat
          label="Showing"
          value={library.reels.length}
          hint={query.active ? `of ${plural(library.total, "reel")}` : "Every reel on the account"}
        />
        <Stat label="At 2x or better" value={standouts} hint="Worth another look" />
        <Stat label="From tests" value={fromTests} hint="Posted as trial reels" />
      </div>

      <LibraryFilters query={query} topics={library.topics} />

      {library.total === 0 ? (
        <EmptyState title="No reels yet">
          Reels are imported when Instagram is connected, and every trial reel a test posts is added here.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState
          title="No reels match these filters"
          action={
            <Link
              href="/analytics"
              scroll={false}
              className="text-sm font-medium text-ink underline underline-offset-4"
            >
              Clear the filters
            </Link>
          }
        >
          Try a wider filter. There are {plural(library.total, "reel")} on the account.
        </EmptyState>
      ) : (
        <>
          <ReelTable reels={shown} />
          <ul className="flex flex-col gap-3 md:hidden">
            {shown.map((reel, index) => (
              <li key={reel.id}>
                <ReelCard reel={reel} seed={index} />
              </li>
            ))}
          </ul>
          {ordered.length > shown.length ? (
            <p className="text-sm text-muted">
              Showing the first {shown.length} of {ordered.length}. Narrow the filters to see the rest.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

function ReelLabels({ reel }: { reel: LibraryReel }) {
  const details = [
    shortDate(reel.postedAt),
    reel.format ? FORMAT_LABELS[reel.format] : null,
    reel.hookType ? `${HOOK_TYPE_LABELS[reel.hookType]} hook` : null,
    reel.topic,
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      {reel.isTrial ? <Badge tone="outline">Trial reel</Badge> : null}
      {reel.fromTest ? (
        reel.projectId ? (
          <Link
            href={`/projects/${reel.projectId}/test`}
            className="inline-flex items-center rounded-full bg-sky-wash px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-sky hover:underline"
          >
            From a test
          </Link>
        ) : (
          <Badge tone="sky">From a test</Badge>
        )
      ) : null}
      <span>{details.join(" · ")}</span>
    </div>
  );
}

// Alignment and colour are added per cell, so no two classes here ever compete.
const NUMBER_CELL = "px-3 py-3 text-right font-mono text-sm tabular-nums";
// Header labels may wrap onto two lines, which keeps the table inside a tablet-width column.
const HEAD_CELL = "px-3 py-2.5 align-bottom font-mono text-[11px] leading-tight font-medium tracking-[0.14em] text-muted uppercase";

function ReelTable({ reels }: { reels: LibraryReel[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-card md:block">
      <table className="w-full min-w-[40rem] border-collapse">
        <caption className="sr-only">Reels with their metrics and how they compare with your median</caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${HEAD_CELL} pl-4 text-left`}>
              Reel
            </th>
            {["Views", "Vs median", "Reach", "Skip rate", "Watch time", "Shares"].map((label) => (
              <th key={label} scope="col" className={`${HEAD_CELL} text-right`}>
                {label}
              </th>
            ))}
            <th scope="col" className={`${HEAD_CELL} pr-4 text-right`}>
              Saves
            </th>
          </tr>
        </thead>
        <tbody>
          {reels.map((reel, index) => (
            <tr
              key={reel.id}
              className={cn("border-b border-line last:border-b-0", reel.multiple >= 2 && "bg-lime-wash/50")}
            >
              <th scope="row" className="py-3 pr-3 pl-4 text-left font-normal">
                <div className="flex items-center gap-3">
                  <ReelPoster src={reel.thumbnailUrl} alt="" seed={index} className="w-9 shrink-0 rounded-lg!" />
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="line-clamp-2 max-w-md text-sm leading-snug font-medium text-ink">
                      {reelLine(reel)}
                    </p>
                    <ReelLabels reel={reel} />
                  </div>
                </div>
              </th>
              <td className={`${NUMBER_CELL} text-ink`}>{compact(reel.views)}</td>
              <td className="px-3 py-3 text-right">
                <MultipleBadge value={reel.multiple} />
              </td>
              <td className={`${NUMBER_CELL} text-ink-soft`}>{compact(reel.reach)}</td>
              <td className={`${NUMBER_CELL} text-ink-soft`}>{percent(reel.skipRate)}</td>
              <td className={`${NUMBER_CELL} text-ink-soft`}>{seconds(reel.watchTimeSec)}</td>
              <td className={`${NUMBER_CELL} text-ink-soft`}>{compact(reel.shares)}</td>
              <td className={`${NUMBER_CELL} pr-4 text-ink-soft`}>{compact(reel.saves)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReelCard({ reel, seed }: { reel: LibraryReel; seed: number }) {
  const metrics: Array<[string, string]> = [
    ["Views", compact(reel.views)],
    ["Reach", compact(reel.reach)],
    ["Skip rate", percent(reel.skipRate)],
    ["Watch time", seconds(reel.watchTimeSec)],
    ["Shares", compact(reel.shares)],
    ["Saves", compact(reel.saves)],
  ];
  return (
    <Card className={cn("flex flex-col gap-3 p-3", reel.multiple >= 2 && "border-lime-deep/30!")}>
      <div className="flex gap-3">
        <ReelPoster src={reel.thumbnailUrl} alt="" seed={seed} className="w-14 shrink-0 self-start rounded-xl!" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 text-sm leading-snug font-medium text-ink">{reelLine(reel)}</p>
            <MultipleBadge value={reel.multiple} className="shrink-0" />
          </div>
          <ReelLabels reel={reel} />
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-2 border-t border-line pt-3">
        {metrics.map(([label, value]) => (
          <div key={label} className="flex flex-col">
            <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</dt>
            <dd className="font-mono text-sm text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
