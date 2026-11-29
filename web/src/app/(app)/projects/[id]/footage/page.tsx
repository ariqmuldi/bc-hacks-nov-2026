import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { lineForShot, partLabel } from "@/lib/engine/parts";
import { activeProjectJobs } from "@/lib/jobs/queue";
import { projectAssets } from "@/lib/services/assets";
import { projectShots } from "@/lib/services/projects";
import { appUrl } from "@/lib/storage";
import { plural, truncate } from "@/lib/utils";
import { useSampleFootage } from "../../actions";
import { ClipBoard, type BoardClip, type BoardShot } from "../_components/clip-board";
import { loadProject } from "../_components/load";
import { Uploader } from "../_components/uploader";

export const metadata: Metadata = { title: "Footage" };

export default function FootagePage({ params }: PageProps<"/projects/[id]/footage">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Footage params={params} />
    </Suspense>
  );
}

// Named without the "use" prefix so it isn't mistaken for a hook.
const addSampleClips = useSampleFootage;

async function Footage({ params }: Pick<PageProps<"/projects/[id]/footage">, "params">) {
  const { project } = await loadProject(params);
  if (project.kind === "faceless") redirect(`/projects/${project.id}/variants`);
  if (!project.script) {
    return <EmptyState title="Footage comes after the script">Once the script is written you can upload clips against it.</EmptyState>;
  }

  const [assets, shots, jobs] = await Promise.all([
    projectAssets(project.id),
    projectShots(project.id),
    activeProjectJobs(project.id),
  ]);
  const locked = ["testing", "decided", "pushed"].includes(project.status);
  const working =
    jobs.some((job) => job.type === "project.ingest") ||
    assets.some((asset) => asset.status === "uploaded" || asset.status === "processing");
  const ready = assets.filter((asset) => asset.status === "ready");
  const failed = assets.filter((asset) => asset.status === "failed");

  const boardShots: BoardShot[] = shots.map((shot) => ({
    id: shot.id,
    group: partLabel(project.script, shot.beat),
    type: shot.type,
    text: shot.type === "a_roll" ? `"${lineForShot(project.script, shot.beat)}"` : shot.description,
  }));
  const boardClips: BoardClip[] = ready.map((asset) => ({
    id: asset.id,
    filename: asset.filename,
    kind: asset.kind,
    duration: asset.duration,
    thumb: appUrl(asset.thumbKey),
    shotId: asset.shotId,
    said: asset.transcript?.text ? truncate(asset.transcript.text, 80) : null,
    description: asset.description,
  }));
  const spoken = ready.filter((asset) => asset.kind === "a_roll").length;
  const estimated = ready.some((asset) => asset.transcript?.source === "estimated");

  return (
    <div className="flex flex-col gap-6">
      <LiveRefresh active={working} intervalMs={1500} />
      {locked ? (
        <Notice>This video has been posted for testing, so its footage is locked.</Notice>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Uploader projectId={project.id} />
          <Card className="flex flex-col gap-3 p-5">
            <p className="text-[15px] font-medium text-ink">Nothing filmed yet?</p>
            <p className="text-sm leading-relaxed text-muted">
              Generate stand-in clips for this script: each line read by the system voice, plus a few
              B-roll placeholders. Good for trying the rest of the flow.
            </p>
            <form action={addSampleClips.bind(null, project.id)}>
              <SubmitButton variant="outline" pendingLabel="Generating, about 15 seconds…">
                Use sample footage
              </SubmitButton>
            </form>
          </Card>
        </div>
      )}

      {working ? (
        <Notice className="flex items-center gap-3">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
          Reading the clips, transcribing the ones with speech, and matching them to the shot list.
        </Notice>
      ) : null}

      {failed.length ? (
        <Notice tone="warn">
          {plural(failed.length, "clip")} couldn&apos;t be read: {failed.map((asset) => `${asset.filename} (${asset.error ?? "unknown error"})`).join("; ")}
        </Notice>
      ) : null}

      {estimated ? (
        <Notice>
          Some clips have no transcript, so their caption timings are estimated from the script. Install
          Whisper or set OPENAI_API_KEY for word-accurate captions.
        </Notice>
      ) : null}

      {ready.length ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">
              {plural(ready.length, "clip")}: {spoken} with speech, {ready.length - spoken} B-roll.{" "}
              {plural(ready.filter((asset) => asset.shotId).length, "clip")} matched to the shot list. B-roll is
              also saved to your library.
            </p>
            {locked ? null : (
              <ButtonLink href={`/projects/${project.id}/variants`} className="shrink-0">
                Plan the variants
              </ButtonLink>
            )}
          </div>
          <ClipBoard shots={boardShots} clips={boardClips} locked={locked} />
        </>
      ) : working ? null : (
        <EmptyState title="No clips yet">
          Film from the shot list, then drop everything in at once. Unmatched clips land in a tray you can
          sort by hand.
        </EmptyState>
      )}
    </div>
  );
}
