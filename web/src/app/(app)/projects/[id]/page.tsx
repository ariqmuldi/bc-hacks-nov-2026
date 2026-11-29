import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Smartphone } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { claudeAvailable } from "@/lib/ai/client";
import { activeProjectJobs, lastFailedJob } from "@/lib/jobs/queue";
import { removeProject, retryScript } from "../actions";
import { loadProject } from "./_components/load";
import { ScriptEditor } from "./_components/script-editor";

export const metadata: Metadata = { title: "Script" };

export default function ScriptPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ScriptTab params={params} />
    </Suspense>
  );
}

async function ScriptTab({ params }: Pick<PageProps<"/projects/[id]">, "params">) {
  const { project } = await loadProject(params);
  if (project.kind === "faceless") redirect(`/projects/${project.id}/variants`);

  if (!project.script) {
    const [jobs, failed] = await Promise.all([
      activeProjectJobs(project.id),
      lastFailedJob(project.id, "project.script"),
    ]);
    const writing = jobs.some((job) => job.type === "project.script");
    return (
      <Card className="flex flex-col items-start gap-4 p-6">
        <LiveRefresh active={writing} intervalMs={1200} />
        {writing ? (
          <>
            <p className="font-display text-2xl tracking-tight">Writing your script</p>
            <p className="max-w-xl text-[15px] leading-relaxed text-muted">
              Three to five hooks, the body in short beats, one closing line, and a shot list to tick
              off. This takes a few seconds.
            </p>
            <div className="flex w-full flex-col gap-2" aria-hidden>
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-24" />
            </div>
          </>
        ) : (
          <>
            <Notice tone="warn" className="w-full">
              The script couldn&apos;t be written{failed?.lastError ? `: ${failed.lastError}` : "."}
            </Notice>
            <div className="flex gap-2">
              <form action={retryScript.bind(null, project.id)}>
                <SubmitButton>Try again</SubmitButton>
              </form>
              <form action={removeProject.bind(null, project.id)}>
                <SubmitButton variant="ghost">Delete project</SubmitButton>
              </form>
            </div>
          </>
        )}
      </Card>
    );
  }

  const readOnly = ["testing", "decided", "pushed"].includes(project.status);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-[15px] leading-relaxed text-muted">{project.angle}</p>
        <ButtonLink href={`/projects/${project.id}/teleprompter`} variant="accent" className="shrink-0">
          <Smartphone className="size-4" aria-hidden />
          Open teleprompter
        </ButtonLink>
      </div>
      {project.generatedBy === "offline" ? (
        <Notice>
          This draft came from a built-in template{claudeAvailable() ? " because the Claude request failed" : ""}. Set
          ANTHROPIC_API_KEY to get scripts written in your voice from your profile and past reels. Either
          way, everything below is yours to edit.
        </Notice>
      ) : null}
      {readOnly ? <Notice>This video has been posted for testing, so its script is locked.</Notice> : null}
      <ScriptEditor
        key={project.updatedAt.getTime()}
        projectId={project.id}
        script={project.script}
        readOnly={readOnly}
      />
      {readOnly ? null : (
        <form action={removeProject.bind(null, project.id)} className="self-start">
          <SubmitButton variant="ghost" size="sm" className="text-muted">
            Delete this project
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
