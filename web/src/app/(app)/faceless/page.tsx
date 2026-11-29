import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Ghost, LoaderCircle } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, Notice, PageHeader, Skeleton } from "@/components/ui/misc";
import { requireOnboardedCreator } from "@/lib/auth/session";
import type { Project, Variant } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { activeCreatorJobs } from "@/lib/jobs/queue";
import { facelessMadeToday, facelessProjects } from "@/lib/services/faceless";
import { testView, type TestView } from "@/lib/services/tests";
import { projectVariants } from "@/lib/services/variants";
import { plural, shortDate } from "@/lib/utils";
import { FACELESS_LABELS } from "@/types/domain";
import { AutopilotCard } from "./_components/autopilot-card";
import { MakeNow } from "./_components/make-now";
import { ReelCard } from "./_components/reel-card";
import { lastGenerationError } from "./_lib/jobs";

export const metadata: Metadata = { title: "Faceless" };

/** Reels shown with their wordings and previews. Older ones are listed by title only. */
const FULL_CARDS = 10;

const POSTED = ["testing", "decided", "pushed"];

const STATUS_TEXT: Record<Project["status"], string> = {
  scripting: "Draft",
  filming: "Draft",
  editing: "Rendering",
  review: "Needs approval",
  testing: "Testing",
  decided: "Winner picked",
  pushed: "Shared",
};

export default function FacelessPage({ searchParams }: PageProps<"/faceless">) {
  return (
    <Suspense fallback={<PageSkeleton cards={2} tall />}>
      <Faceless searchParams={searchParams} />
    </Suspense>
  );
}

type QueueEntry = { project: Project; variants: Variant[]; view: TestView | null };

async function Faceless({ searchParams }: Pick<PageProps<"/faceless">, "searchParams">) {
  const creator = await requireOnboardedCreator();
  const { open } = await searchParams;
  const openId = typeof open === "string" ? open : null;

  const madeToday = await facelessMadeToday(creator.id);
  const writing = await activeCreatorJobs(creator.id, ["faceless.generate"]);
  const failure = writing.length === 0 ? await lastGenerationError(creator.id) : null;
  const all = await facelessProjects(creator.id);

  // The reel a notification points at is always shown in full, wherever it sits in the list.
  const recent = all.slice(0, FULL_CARDS);
  const opened = openId ? all.find((project) => project.id === openId) : undefined;
  const shown = opened && !recent.includes(opened) ? [opened, ...recent] : recent;
  const older = all.filter((project) => !shown.includes(project));

  const queue: QueueEntry[] = [];
  for (const project of shown) {
    queue.push({
      project,
      variants: await projectVariants(project.id),
      view: POSTED.includes(project.status) ? await testView(project) : null,
    });
  }

  const simulated = creator.igMode === "simulated";
  const rendering = queue.some((entry) => entry.project.status === "editing");
  // A test that failed to post stays in "testing" but has nothing left to wait for.
  const testing = queue.filter(
    (entry) => entry.project.status === "testing" && entry.view?.test.status !== "failed",
  );
  const busy = writing.length > 0 || rendering;
  // A simulated test finishes in a minute or two. A real one takes a day, so check on it gently.
  const quickTest = testing.some((entry) => entry.view?.test.simulated ?? true);

  return (
    <div className="flex flex-col gap-8">
      <LiveRefresh active={busy || testing.length > 0} intervalMs={busy || quickTest ? 1500 : 20_000} />

      <PageHeader eyebrow="Faceless" title="Reels that need no filming">
        A background clip, a line or two of text and a trending track. They go through the same trial reel test
        as your filmed reels, so they cost you nothing but approval.
      </PageHeader>

      {simulated ? (
        <Notice>
          Instagram is simulated on this account. Approving a reel here runs a made-up test with made-up
          numbers, and nothing is published.
        </Notice>
      ) : null}
      {failure ? (
        <Notice tone="warn">
          The last faceless reel could not be made: {failure} Pick a format to try again.
        </Notice>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <AutopilotCard settings={creator.settings.faceless} madeToday={madeToday} />
        <MakeNow inProgress={writing.length} />
      </div>

      <p className="max-w-3xl text-sm leading-relaxed text-muted">
        Clips come from your{" "}
        <Link href="/library" className="font-medium text-ink-soft underline underline-offset-2 hover:text-ink">
          B-roll library
        </Link>
        , which fills up with everything you upload through projects.{" "}
        {env.pexelsKey
          ? "When nothing there fits the text, a licensed stock clip from Pexels is used instead."
          : "If it is empty, a plain moving backdrop stands in. Set PEXELS_API_KEY and a licensed stock clip is used whenever nothing in the library fits."}{" "}
        The track comes from Instagram&apos;s trending list, limited to what Meta has cleared for other apps.
      </p>

      <section aria-labelledby="faceless-queue" className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-4">
          <h2 id="faceless-queue" className="font-display text-3xl tracking-tight text-ink">
            The queue
          </h2>
          {all.length > 0 ? (
            <p className="font-mono text-xs text-muted">{plural(all.length, "reel")} so far</p>
          ) : null}
        </div>

        {writing.slice(0, 3).map((job) => (
          <Card key={job.id}>
            <CardBody className="flex flex-col gap-4">
              <p className="flex items-center gap-2 text-[15px] font-medium text-ink" role="status">
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
                Writing and picking a clip
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:max-w-2xl">
                <Skeleton className="aspect-[9/16] rounded-2xl" />
                <Skeleton className="aspect-[9/16] rounded-2xl" />
                <Skeleton className="hidden aspect-[9/16] rounded-2xl sm:block" />
              </div>
            </CardBody>
          </Card>
        ))}

        {queue.map((entry) => (
          <ReelCard
            key={entry.project.id}
            project={entry.project}
            variants={entry.variants}
            view={entry.view}
            simulated={simulated}
            highlighted={entry.project.id === openId}
          />
        ))}

        {all.length === 0 && writing.length === 0 ? (
          <EmptyState icon={<Ghost className="size-7" aria-hidden />} title="No faceless reels yet">
            Pick a format above to make one now, or turn on autopilot and they will be waiting for your approval
            each day.
          </EmptyState>
        ) : null}

        {older.length > 0 ? (
          <div className="flex flex-col gap-2 pt-2">
            <h3 className="font-mono text-[11px] font-medium tracking-[0.14em] text-muted uppercase">Earlier</h3>
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {older.map((project) => (
                <li key={project.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <Link
                      href={POSTED.includes(project.status) ? `/projects/${project.id}/test` : `/faceless?open=${project.id}`}
                      className="block truncate text-sm font-medium text-ink hover:underline"
                    >
                      {project.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {project.facelessSpec ? `${FACELESS_LABELS[project.facelessSpec.format]} · ` : ""}
                      {shortDate(project.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{STATUS_TEXT[project.status]}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
