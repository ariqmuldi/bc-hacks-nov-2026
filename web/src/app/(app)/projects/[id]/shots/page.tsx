import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { EmptyState, Progress, Skeleton } from "@/components/ui/misc";
import type { Shot } from "@/lib/db/schema";
import { lineForShot, partLabel } from "@/lib/engine/parts";
import { projectShots } from "@/lib/services/projects";
import { cn, plural, seconds } from "@/lib/utils";
import { toggleShot } from "../../actions";
import { loadProject } from "../_components/load";

export const metadata: Metadata = { title: "Shot list" };

export default function ShotsPage({ params }: PageProps<"/projects/[id]/shots">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ShotList params={params} />
    </Suspense>
  );
}

function ShotRow({ shot, line }: { shot: Shot; line: string }) {
  const aRoll = shot.type === "a_roll";
  return (
    <li>
      <form action={toggleShot.bind(null, shot.id, !shot.done)}>
        <button
          type="submit"
          role="checkbox"
          aria-checked={shot.done}
          className="group flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-wash"
        >
          <span
            className={cn(
              "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition-colors",
              shot.done ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface group-hover:border-ink",
            )}
            aria-hidden
          >
            {shot.done ? <Check className="size-3.5" strokeWidth={3} /> : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={aRoll ? "dark" : "outline"}>{aRoll ? "A-roll" : "B-roll"}</Badge>
              {aRoll ? (
                <span className="text-xs text-muted">
                  {shot.framing} · {shot.eyeline}
                </span>
              ) : shot.targetSeconds ? (
                <span className="font-mono text-xs text-muted">{seconds(shot.targetSeconds)}</span>
              ) : null}
            </span>
            <span className={cn("mt-1 block text-[15px] leading-snug", shot.done ? "text-muted line-through" : "text-ink")}>
              {aRoll ? `"${line}"` : shot.description}
            </span>
          </span>
        </button>
      </form>
    </li>
  );
}

async function ShotList({ params }: Pick<PageProps<"/projects/[id]/shots">, "params">) {
  const { project } = await loadProject(params);
  if (project.kind === "faceless") redirect(`/projects/${project.id}/variants`);
  const shots = await projectShots(project.id);
  if (!project.script || shots.length === 0) {
    return (
      <EmptyState title="The shot list comes with the script">
        Once the script is written, every spoken line and every B-roll suggestion appears here as a shot to tick off.
      </EmptyState>
    );
  }

  const groups: Array<{ beat: string; shots: Shot[] }> = [];
  for (const shot of shots) {
    const last = groups[groups.length - 1];
    if (last && last.beat === shot.beat) last.shots.push(shot);
    else groups.push({ beat: shot.beat, shots: [shot] });
  }
  const done = shots.filter((shot) => shot.done).length;
  const missing = shots.filter((shot) => !shot.done);
  const missingSpoken = missing.filter((shot) => shot.type === "a_roll").map((shot) => partLabel(project.script, shot.beat));

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-4">
        {groups.map((group) => (
          <Card key={group.beat} className="p-4">
            <Eyebrow className="mb-1 px-2">{partLabel(project.script, group.beat)}</Eyebrow>
            <ul>
              {group.shots.map((shot) => (
                <ShotRow key={shot.id} shot={shot} line={lineForShot(project.script, shot.beat)} />
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <Card className="flex flex-col gap-4 p-5">
          <div>
            <p className="font-mono text-3xl tabular-nums">
              {done}
              <span className="text-muted">/{shots.length}</span>
            </p>
            <p className="text-sm text-muted">shots done</p>
          </div>
          <Progress value={done / shots.length} tone="lime" />
          {missing.length === 0 ? (
            <p className="text-sm leading-relaxed text-ink-soft">Everything is shot. Upload the clips and plan the variants.</p>
          ) : (
            <div className="text-sm leading-relaxed text-ink-soft">
              <p className="font-medium text-ink">Still missing</p>
              <p className="mt-1">
                {missingSpoken.length ? `${missingSpoken.join(", ")}. ` : "All the spoken lines are covered. "}
                {missing.length - missingSpoken.length > 0
                  ? `${plural(missing.length - missingSpoken.length, "B-roll shot")} to go.`
                  : ""}
              </p>
              <p className="mt-2 text-muted">
                B-roll is optional. A hook you don&apos;t film is left out of the test.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <ButtonLink href={`/projects/${project.id}/teleprompter`} variant="outline">
              Teleprompter
            </ButtonLink>
            <ButtonLink href={`/projects/${project.id}/footage`}>Upload footage</ButtonLink>
          </div>
        </Card>
      </aside>
    </div>
  );
}
