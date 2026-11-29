import type { Metadata } from "next";
import { Suspense } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { EmptyState, Notice, Progress, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { axisOptions, axisValueLabel, buildVariantMatrix } from "@/lib/engine/axes";
import { activeProjectJobs, lastFailedJob } from "@/lib/jobs/queue";
import { projectVariants, testOptions } from "@/lib/services/variants";
import { plural } from "@/lib/utils";
import { AXIS_HELP, AXIS_KEYS, AXIS_LABELS } from "@/types/domain";
import { approveBatch, generateVariants } from "../../actions";
import { loadProject } from "../_components/load";
import { VariantCard } from "../_components/variant-card";

export const metadata: Metadata = { title: "Variants" };

export default function VariantsPage({ params }: PageProps<"/projects/[id]/variants">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Variants params={params} />
    </Suspense>
  );
}

async function Variants({ params }: Pick<PageProps<"/projects/[id]/variants">, "params">) {
  const { creator, project } = await loadProject(params);
  const [variants, jobs, planFailure, postFailure] = await Promise.all([
    projectVariants(project.id),
    activeProjectJobs(project.id),
    lastFailedJob(project.id, "variants.plan"),
    lastFailedJob(project.id, "test.post"),
  ]);
  const faceless = project.kind === "faceless";
  const posted = ["testing", "decided", "pushed"].includes(project.status);
  const planning = jobs.some((job) => job.type === "variants.plan");
  const rendering = variants.filter((variant) => variant.status === "planned" || variant.status === "rendering");
  const finished = variants.filter((variant) => variant.status !== "planned" && variant.status !== "rendering");
  const ready = variants.filter((variant) => variant.status === "ready");
  const flagged = variants.filter((variant) => variant.status === "flagged");
  const working = planning || rendering.length > 0;
  const options = faceless || posted ? null : await testOptions(project);

  const setup =
    !faceless && !posted && !working ? (
      options ? (
        <SetupForm
          projectId={project.id}
          count={project.variantCount}
          locked={project.lockedAxes}
          options={options}
          script={project.script}
          hasVariants={variants.length > 0}
        />
      ) : (
        <EmptyState
          title="Upload footage first"
          action={<ButtonLink href={`/projects/${project.id}/footage`}>Go to footage</ButtonLink>}
        >
          Variants are cut from your clips. Once at least one spoken clip matches the script, you can plan
          the test here.
        </EmptyState>
      )
    ) : null;

  return (
    <div className="flex flex-col gap-6">
      <LiveRefresh active={working} intervalMs={1200} />

      {planFailure && variants.length === 0 && !working ? (
        <Notice tone="warn">The variants couldn&apos;t be planned: {planFailure.lastError}</Notice>
      ) : null}

      {postFailure && project.status === "review" ? (
        <Notice tone="warn">
          The last attempt to post these as trial reels failed: {postFailure.lastError} Nothing was posted. Fix
          that and approve the batch again.
        </Notice>
      ) : null}

      {working ? (
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex items-center gap-3">
            <LoaderCircle className="size-4 animate-spin text-muted" aria-hidden />
            <p className="text-[15px] font-medium text-ink">
              {planning && variants.length === 0
                ? "Writing a cut plan for each variant"
                : `Rendering: ${finished.length} of ${variants.length} done`}
            </p>
          </div>
          <Progress value={variants.length ? finished.length / variants.length : 0.05} tone="lime" />
          <p className="text-sm text-muted">
            Each variant is cut, captioned, rendered at 1080 by 1920 and checked for length, aspect ratio,
            caption sync and audio levels. You can leave this page.
          </p>
        </Card>
      ) : null}

      {variants.length > 0 && !working && !posted ? (
        <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-2xl tracking-tight text-ink">
              {plural(ready.length, "variant")} ready to post
            </p>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
              Watch them, remove any you don&apos;t want, then approve the batch. Approved variants post as
              trial reels, shown to people who don&apos;t follow you
              {creator.igMode === "simulated" ? " (simulated on this account)" : ""}.
              {flagged.length ? ` ${plural(flagged.length, "flagged variant")} will be left out.` : ""}
            </p>
          </div>
          <form action={approveBatch.bind(null, project.id)} className="shrink-0">
            <SubmitButton variant="accent" size="lg" disabled={ready.length === 0} pendingLabel="Posting…">
              <Send className="size-4" aria-hidden />
              Approve and post {ready.length}
            </SubmitButton>
          </form>
        </Card>
      ) : null}

      {posted ? (
        <Notice tone="good" className="flex flex-wrap items-center justify-between gap-3">
          <span>These variants are posted. Results are on the test screen.</span>
          <ButtonLink href={`/projects/${project.id}/test`} size="sm">
            Open the test
          </ButtonLink>
        </Notice>
      ) : null}

      {variants.length ? (
        <section aria-label="Variants" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {variants.map((variant) => (
            <VariantCard key={variant.id} variant={variant} script={project.script} canEdit={!posted && !working} />
          ))}
        </section>
      ) : null}

      {variants.length > 0 && setup ? (
        <details>
          <summary className="cursor-pointer list-none text-sm font-medium text-ink-soft underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
            Change the setup and render again
          </summary>
          <div className="mt-4">{setup}</div>
        </details>
      ) : (
        setup
      )}

      {faceless && variants.length === 0 && !working ? (
        <EmptyState title="No variants">This faceless reel has no renders. Make a new one from the faceless page.</EmptyState>
      ) : null}
    </div>
  );
}

type SetupProps = {
  projectId: string;
  count: number;
  locked: Record<string, string | undefined>;
  options: NonNullable<Awaited<ReturnType<typeof testOptions>>>;
  script: Awaited<ReturnType<typeof loadProject>>["project"]["script"];
  hasVariants: boolean;
};

function SetupForm({ projectId, count, locked, options, script, hasVariants }: SetupProps) {
  const pinned = { ...locked, ...(options.context.canTighten ? {} : { length: "full" }) };
  const preview = buildVariantMatrix(options.context, count, pinned, script);
  return (
    <Card className="flex flex-col gap-6 p-5">
      <div>
        <p className="font-display text-2xl tracking-tight text-ink">Plan the test</p>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
          One baseline, then variants that each change exactly one thing against it, so the result says
          why the winner won. Hooks are varied first because they move results the most.
        </p>
      </div>

      {options.warnings.length ? (
        <Notice tone="warn">
          <ul className="list-disc pl-4">
            {options.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <form action={generateVariants.bind(null, projectId)} className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="How many variants" htmlFor="count" hint="3 to 15. The default is 12.">
            <Select id="count" name="count" defaultValue={String(count)}>
              {Array.from({ length: 13 }, (_unused, index) => index + 3).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
          {AXIS_KEYS.map((axis) => {
            const choices = axisOptions(axis, options.context).filter(
              (value) => axis !== "length" || options.context.canTighten || value === "full",
            );
            return (
              <Field key={axis} label={AXIS_LABELS[axis]} htmlFor={`lock-${axis}`} hint={AXIS_HELP[axis]}>
                <Select id={`lock-${axis}`} name={`lock:${axis}`} defaultValue={locked[axis] ?? "vary"} disabled={choices.length < 2}>
                  <option value="vary">{choices.length < 2 ? "Only one option" : "Vary it"}</option>
                  {choices.length < 2
                    ? null
                    : choices.map((value) => (
                        <option key={value} value={value}>
                          Lock: {axisValueLabel(axis, value, script, "short")}
                        </option>
                      ))}
                </Select>
              </Field>
            );
          })}
        </div>

        <div>
          <Eyebrow className="mb-2">With the saved setup, this test would be</Eyebrow>
          <div className="flex flex-wrap gap-1.5">
            {preview.map((entry, index) => (
              <Badge key={`${entry.label}-${index}`} tone={index === 0 ? "dark" : entry.changedAxis === "hook" ? "lime" : "neutral"}>
                {entry.label}
              </Badge>
            ))}
          </div>
          {preview.length < count ? (
            <p className="mt-2 text-sm text-muted">
              Only {preview.length} distinct variants are possible with this footage and these locks.
            </p>
          ) : null}
        </div>

        <div>
          <SubmitButton size="lg" pendingLabel="Starting…">
            {hasVariants ? "Render a fresh batch" : "Generate the variants"}
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}
