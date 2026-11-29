import type { Metadata } from "next";
import { Suspense } from "react";
import { Radar as RadarIcon } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Notice, PageHeader, Skeleton } from "@/components/ui/misc";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { activeCreatorJobs } from "@/lib/jobs/queue";
import { listCompetitors, outlierFeed } from "@/lib/services/competitors";
import { plural } from "@/lib/utils";
import { OutlierFeed } from "./_components/outlier-feed";
import { TrackedAccounts } from "./_components/tracked-accounts";

export const metadata: Metadata = { title: "Radar" };

export default function RadarPage() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader eyebrow="Radar" title="What's overperforming right now">
        Every post is scored against its own account: its views divided by that account&apos;s median views. A
        post at 5x its median is a signal even on a small account.
      </PageHeader>
      <Suspense fallback={<RadarSkeleton />}>
        <Radar />
      </Suspense>
    </div>
  );
}

async function Radar() {
  const creator = await requireOnboardedCreator();
  const accounts = await listCompetitors(creator.id);
  const posts = await outlierFeed(creator.id, { limit: 40, minScore: 1 });
  const refreshing = (await activeCreatorJobs(creator.id, ["competitors.refresh"])).length > 0;
  const now = new Date();
  const strong = posts.filter((post) => post.outlierScore >= 3).length;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <LiveRefresh active={refreshing} intervalMs={2000} />

      <aside className="flex flex-col gap-4 lg:sticky lg:top-10 lg:order-2" aria-label="Tracked accounts">
        <TrackedAccounts accounts={accounts} refreshing={refreshing} now={now} />
        {creator.igMode !== "live" ? (
          <Notice>
            Instagram is simulated on this account, so these accounts and their numbers are made up. Connect a
            real account to track real ones.
          </Notice>
        ) : null}
        <p className="px-1 text-[13px] leading-relaxed text-muted">
          Only Business and Creator accounts can be tracked, and age-gated accounts return nothing. Instagram
          also withholds the video file for reels with licensed audio or downloads turned off, so posts are
          scored on their metrics and captions, not on what is said in the video.
        </p>
      </aside>

      <section className="flex min-w-0 flex-col gap-5 lg:order-1" aria-labelledby="feed-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="feed-title" className="font-display text-3xl leading-tight tracking-tight text-ink">
              Outlier feed
            </h2>
            <p className="mt-1 text-[15px] text-muted">
              The last 30 days across every account you track, strongest first.
            </p>
          </div>
          {posts.length > 0 ? (
            <div className="flex items-center gap-2">
              <Badge>{plural(posts.length, "post")} above median</Badge>
              {strong > 0 ? <Badge tone="coral">{strong} at 3x or more</Badge> : null}
            </div>
          ) : null}
        </div>

        {posts.length > 0 ? (
          <OutlierFeed posts={posts} />
        ) : accounts.length === 0 ? (
          <EmptyState icon={<RadarIcon className="size-6" aria-hidden />} title="Nobody on your radar yet">
            Add three to ten accounts whose reels you want to learn from. Their overperforming posts show up
            here and feed each morning&apos;s ideas.
          </EmptyState>
        ) : refreshing ? (
          <EmptyState icon={<RadarIcon className="size-6" aria-hidden />} title="Pulling recent posts">
            This takes a moment. The feed fills in as each account comes back.
          </EmptyState>
        ) : (
          <EmptyState icon={<RadarIcon className="size-6" aria-hidden />} title="Nothing above median yet">
            None of your tracked accounts has a post from the last 30 days that beat its own median. Refresh to
            pull the latest, or add more accounts.
          </EmptyState>
        )}
      </section>
    </div>
  );
}

function RadarSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-64 lg:order-2" />
      <div className="flex flex-col gap-3 lg:order-1">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
    </div>
  );
}
