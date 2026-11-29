import Link from "next/link";
import { Check, ChevronDown, FlaskConical, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, Progress } from "@/components/ui/misc";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { findings, type Finding } from "@/lib/services/analytics";
import { plural } from "@/lib/utils";

/** "What's working": plain rules drawn from finished tests, each with the tests behind it. */
export async function FindingsSection() {
  const creator = await requireOnboardedCreator();
  const found = await findings(creator.id);

  if (found.length === 0) {
    return (
      <EmptyState icon={<FlaskConical className="size-6" aria-hidden />} title="No findings yet">
        Findings appear after two finished tests. Each one is a plain rule, such as which kind of hook wins,
        with links to the tests behind it.
      </EmptyState>
    );
  }

  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {found.map((finding) => (
        <li key={finding.key}>
          <FindingCard finding={finding} />
        </li>
      ))}
    </ul>
  );
}

function FindingCard({ finding }: { finding: Finding }) {
  const against = finding.total - finding.wins;
  return (
    <Card className="flex h-full flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[17px] leading-snug font-medium text-ink">{finding.statement}</p>
        {finding.total < 3 ? (
          <Badge tone="outline" className="shrink-0">
            Early signal
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Progress value={finding.wins / finding.total} />
        <p className="flex justify-between font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
          <span>{finding.wins} agree</span>
          <span>{against === 0 ? "none against" : `${against} against`}</span>
        </p>
      </div>

      <details className="group mt-auto border-t border-line pt-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-sm font-medium text-ink-soft hover:text-ink [&::-webkit-details-marker]:hidden">
          The {plural(finding.evidence.length, "test")} behind it
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="mt-2 flex flex-col">
          {finding.evidence.map((item, index) => (
            <li key={`${item.projectId}-${index}`}>
              <Link
                href={`/projects/${item.projectId}/test`}
                className="flex items-start gap-2.5 rounded-lg px-1 py-1.5 text-sm text-ink-soft transition-colors hover:bg-wash hover:text-ink"
              >
                {item.agrees ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-lime-deep" aria-hidden />
                ) : (
                  <X className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2">{item.title}</span>
                  <span className="text-xs text-muted">{item.agrees ? "Agrees" : "Went the other way"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
