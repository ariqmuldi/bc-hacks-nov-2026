import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Repeat2 } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { PageSkeleton } from "@/components/page-skeleton";
import { ReelPoster } from "@/components/reel-poster";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { repeatCandidates } from "@/lib/services/analytics";
import { outlierFeed } from "@/lib/services/competitors";
import { savedIdeas, todaysIdeas } from "@/lib/services/ideas";
import { listProjects } from "@/lib/services/projects";
import { recentTests } from "@/lib/services/tests";
import { compact, multiple, truncate } from "@/lib/utils";
import { IdeaCard } from "./_components/idea-card";
import { TestStrip } from "./_components/test-strip";

export const metadata: Metadata = { title: "Today" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} tall />}>
      <Dashboard />
    </Suspense>
  );
}

const IN_PROGRESS: Record<string, string> = {
  scripting: "Script being written",
  filming: "Ready to film",
  editing: "Variants rendering",
  review: "Variants ready to review",
};

async function Dashboard() {
  const creator = await requireOnboardedCreator();
  const [today, saved, tests, repeats, feed, projects] = await Promise.all([
    todaysIdeas(creator.id),
    savedIdeas(creator.id),
    recentTests(creator.id),
    repeatCandidates(creator.id, 3),
    outlierFeed(creator.id, { limit: 400 }),
    listProjects(creator.id),
  ]);
  const posts = new Map(feed.map((post) => [post.id, post]));
  const sourcesOf = (ids: string[]) => ids.map((id) => posts.get(id)).filter((post) => post !== undefined).slice(0, 2);
  const open = projects.filter((project) => project.kind === "filmed" && IN_PROGRESS[project.status]).slice(0, 4);
  const earlier = saved.filter((idea) => idea.batchDate !== today.date);
  const testsRunning = tests.some((entry) => entry.test.status === "posting" || entry.test.status === "running");
  const date = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="flex flex-col gap-10">
      <LiveRefresh active={today.generating || testsRunning} intervalMs={today.generating ? 1500 : 4000} />
      <PageHeader eyebrow={date} title="What to film today">
        Five ideas, each rewritten for your voice and backed by a post that is overperforming on an
        account you track.
      </PageHeader>

      {tests.length ? (
        <section aria-labelledby="tests-heading" className="flex flex-col gap-3">
          <Eyebrow id="tests-heading">Recent tests</Eyebrow>
          <div className="grid gap-3 lg:grid-cols-2">
            {tests.map((summary) => (
              <TestStrip key={summary.test.id} summary={summary} />
            ))}
          </div>
        </section>
      ) : null}

      {open.length ? (
        <section aria-labelledby="open-heading" className="flex flex-col gap-3">
          <Eyebrow id="open-heading">Pick up where you left off</Eyebrow>
          <div className="grid gap-3 sm:grid-cols-2">
            {open.map((project) => (
              <Link
                key={project.id}
                href={project.status === "review" || project.status === "editing" ? `/projects/${project.id}/variants` : `/projects/${project.id}`}
                className="group flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-ink"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink">{project.title}</span>
                  <span className="text-sm text-muted">{IN_PROGRESS[project.status]}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted group-hover:text-ink" aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="ideas-heading" className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-4">
          <Eyebrow id="ideas-heading">Today&apos;s ideas</Eyebrow>
          <Link href="/radar" className="text-sm font-medium text-ink-soft underline-offset-4 hover:underline">
            See the outlier feed
          </Link>
        </div>
        {today.ideas.length ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {today.ideas.map((idea, index) => (
              <IdeaCard key={idea.id} idea={idea} sources={sourcesOf(idea.sourcePostIds)} index={index} />
            ))}
          </div>
        ) : today.generating ? (
          <div className="grid gap-4 xl:grid-cols-2" aria-busy="true">
            <p className="text-sm text-muted xl:col-span-2">
              Reading the last 30 days of posts from the accounts you track and writing today&apos;s ideas.
            </p>
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        ) : (
          <EmptyState
            title="No ideas for today yet"
            action={<ButtonLink href="/radar">Open the radar</ButtonLink>}
          >
            Ideas are built from overperforming posts on the accounts you track. Add a few accounts on
            the radar and today&apos;s ideas will appear here.
          </EmptyState>
        )}
      </section>

      {earlier.length ? (
        <section aria-labelledby="saved-heading" className="flex flex-col gap-4">
          <Eyebrow id="saved-heading">Saved for later</Eyebrow>
          <div className="grid gap-4 xl:grid-cols-2">
            {earlier.slice(0, 4).map((idea, index) => (
              <IdeaCard key={idea.id} idea={idea} sources={sourcesOf(idea.sourcePostIds)} index={index} />
            ))}
          </div>
        </section>
      ) : null}

      {repeats.length ? (
        <section aria-labelledby="repeat-heading" className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-4">
            <Eyebrow id="repeat-heading">Repeat this</Eyebrow>
            <Link href="/analytics" className="text-sm font-medium text-ink-soft underline-offset-4 hover:underline">
              All analytics
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {repeats.map((reel, index) => (
              <Card key={reel.id} className="flex gap-3 p-3">
                <ReelPoster src={reel.thumbnailUrl} alt="" seed={index} className="w-16 shrink-0 rounded-xl" />
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <Badge tone="lime" className="font-mono">
                      {multiple(reel.multiple)}
                    </Badge>
                    <span className="font-mono text-xs text-muted">{compact(reel.views)} views</span>
                  </div>
                  <p className="line-clamp-3 text-sm leading-snug text-ink">
                    {truncate((reel.transcript ?? reel.caption).split("\n")[0], 96)}
                  </p>
                  <Link
                    href="/analytics"
                    className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-ink underline-offset-4 hover:underline"
                  >
                    <Repeat2 className="size-3.5" aria-hidden />
                    Sequel or remake
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
