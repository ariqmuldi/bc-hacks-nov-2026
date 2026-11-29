import Link from "next/link";
import { ArrowUpRight, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ReelPoster } from "@/components/reel-poster";
import { METRIC_LABELS } from "@/lib/engine/scoring";
import { describeWin, type TestSummary } from "@/lib/services/tests";
import { appUrl } from "@/lib/storage";
import { compact, plural } from "@/lib/utils";

const STATUS: Record<string, { label: string; tone: "lime" | "sky" | "neutral" | "coral" | "dark" }> = {
  posting: { label: "Posting", tone: "sky" },
  running: { label: "Collecting results", tone: "sky" },
  decided: { label: "Ready to push", tone: "lime" },
  pushed: { label: "Shared", tone: "dark" },
  failed: { label: "Failed", tone: "coral" },
};

/** One recent test: which variant is winning and whether it is ready to push. */
export function TestStrip({ summary }: { summary: TestSummary }) {
  const { test, project, view } = summary;
  const leader = view?.rows.find((row) => row.variant.id === test.winnerVariantId) ?? view?.rows[0];
  const status = STATUS[test.status] ?? STATUS.running;
  const decided = test.status === "decided" || test.status === "pushed";
  return (
    <Link href={`/projects/${project.id}/test`} className="group block min-w-0">
      <Card className="flex items-center gap-4 p-3 transition-shadow group-hover:shadow-lift">
        <ReelPoster
          src={appUrl(leader?.variant.thumbKey)}
          alt={leader ? `Variant ${leader.variant.ordinal}` : project.title}
          seed={leader?.variant.ordinal ?? 0}
          className="w-14 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            {view?.hours ? <span className="font-mono text-xs text-muted">{view.hours}h in</span> : null}
          </div>
          <p className="truncate text-[15px] font-medium text-ink">{project.title}</p>
          <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted">
            {leader && leader.latest ? (
              <>
                {decided ? <Trophy className="mr-1 inline size-3.5 -translate-y-px text-lime-deep" aria-hidden /> : null}
                Variant {leader.variant.ordinal} ({leader.variant.label}) {decided ? "won" : "is ahead"} with{" "}
                {compact(leader.latest.views)} views
                {!decided && test.metric !== "views" ? `, judged on ${METRIC_LABELS[test.metric].toLowerCase()}` : ""}.
                {decided && view ? ` In short: ${describeWin(view, project.script)}` : ""}
              </>
            ) : (
              `${plural(view?.rows.length ?? 0, "trial reel")} posted. The first numbers arrive after an hour.`
            )}
          </p>
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-ink" aria-hidden />
      </Card>
    </Link>
  );
}
