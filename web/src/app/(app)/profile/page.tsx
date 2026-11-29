import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { LiveRefresh } from "@/components/live-refresh";
import { Card, Eyebrow } from "@/components/ui/card";
import { Notice, PageHeader, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { env, integrationStatus } from "@/lib/env";
import { activeCreatorJobs } from "@/lib/jobs/queue";
import { getProfile } from "@/lib/services/profile";
import { timeAgo } from "@/lib/utils";
import { rewriteProfile } from "./actions";
import { Connections } from "./_components/connections";
import { InstagramCard } from "./_components/instagram-card";
import { Learnings } from "./_components/learnings";
import { ProfileForm } from "./_components/profile-form";
import { TestDefaultsForm } from "./_components/test-defaults-form";

export const metadata: Metadata = { title: "Profile" };

// Set by the Instagram sign-in callback when a reconnection doesn't complete.
const CONNECT_ERRORS: Record<string, string> = {
  denied: "Instagram wasn't connected because the Facebook sign-in was cancelled.",
  no_page: "That Facebook account doesn't manage a Page. Instagram can only be connected through a Facebook Page.",
  no_instagram:
    "None of your Facebook Pages has an Instagram Business or Creator account linked to it. Link one in the Instagram app, then try again.",
  failed: "The connection to Instagram didn't complete. Try again in a moment.",
  not_configured: "This server has no Meta app configured, so only a simulated account can be used.",
};

export default function ProfilePage({ searchParams }: PageProps<"/profile">) {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader eyebrow="Profile" title="Your creator profile">
        Every idea, script and edit is written from this. Change anything that doesn&apos;t sound like you.
      </PageHeader>
      <Suspense fallback={<ProfileSkeleton />}>
        <Profile searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const DRAFTED_BY = {
  claude: "First draft by Claude",
  offline: "First draft from a template, without Claude",
} as const;

async function Profile({ searchParams }: Pick<PageProps<"/profile">, "searchParams">) {
  const creator = await requireOnboardedCreator();
  const { ig_error: igError } = await searchParams;
  const connectError = typeof igError === "string" ? CONNECT_ERRORS[igError] : undefined;
  const profile = await getProfile(creator.id);
  const jobs = await activeCreatorJobs(creator.id, ["profile.generate", "onboarding.import"]);
  const rewriting = jobs.some((job) => job.type === "profile.generate");
  const importing = jobs.some((job) => job.type === "onboarding.import");
  const now = new Date();
  const drafted = profile.generatedBy ? DRAFTED_BY[profile.generatedBy] : "Not drafted yet";

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
      <LiveRefresh active={rewriting || importing} intervalMs={2000} />
      {connectError ? (
        <Notice tone="warn" className="lg:col-span-2">
          {connectError}
        </Notice>
      ) : null}

      <div className="flex min-w-0 flex-col gap-8">
        <Panel
          eyebrow="In your words"
          title="How you sound and what you cover"
          action={
            rewriting ? (
              <p className="inline-flex h-8 items-center gap-2 rounded-full bg-wash px-3 text-[13px] font-medium text-ink-soft" role="status">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                Rewriting
              </p>
            ) : profile.answers ? (
              <form action={rewriteProfile}>
                <SubmitButton variant="outline" size="sm" pendingLabel="Queuing…">
                  Rewrite from my reels
                </SubmitButton>
              </form>
            ) : null
          }
        >
          {rewriting ? (
            <p className="-mt-1 mb-5 text-sm leading-relaxed text-muted">
              A fresh draft is being written from your answers and your last 50 reels. It replaces what is below
              when it lands.
            </p>
          ) : null}
          {/* Keyed on the last update so a rewrite or a save shows the stored text, not what was typed before. */}
          <ProfileForm
            key={profile.updatedAt.getTime()}
            profile={profile}
            disabled={rewriting}
            note={`${drafted} · updated ${timeAgo(profile.updatedAt, now)}`}
          />
        </Panel>

        <Panel
          eyebrow="Written back"
          title="What the system has learned"
          description="Every test result and every idea you pass on is recorded here and fed into the next ideas, scripts and edits."
        >
          <Learnings learnings={profile.learnings} />
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-8">
        <Panel
          eyebrow="Test defaults"
          title="How tests run"
          description="New tests start with these. You can still change them on each test."
        >
          <TestDefaultsForm
            key={`${creator.settings.primaryMetric}-${creator.settings.graduationStrategy}-${creator.settings.defaultVariantCount}`}
            settings={creator.settings}
          />
        </Panel>

        <Panel eyebrow="Instagram" title="Connected account">
          <InstagramCard creator={creator} canConnect={Boolean(env.meta)} importing={importing} />
        </Panel>

        <Panel
          eyebrow="Connections"
          title="What is real on this server"
          description="Live means a real service is configured. A stand-in keeps the product usable without it."
        >
          <Connections integrations={integrationStatus()} />
        </Panel>
      </div>
    </div>
  );
}

type PanelProps = {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
};

function Panel({ eyebrow, title, description, action, children }: PanelProps) {
  return (
    <Card className="p-5 sm:p-6">
      <section aria-label={title}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Eyebrow>{eyebrow}</Eyebrow>
            <h2 className="mt-1.5 font-display text-2xl leading-tight tracking-tight text-ink">{title}</h2>
            {description ? <p className="mt-1.5 text-sm leading-relaxed text-muted">{description}</p> : null}
          </div>
          {action}
        </div>
        {children}
      </section>
    </Card>
  );
}

function ProfileSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem]" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-8">
        <Skeleton className="h-[34rem]" />
        <Skeleton className="h-56" />
      </div>
      <div className="flex flex-col gap-8">
        <Skeleton className="h-96" />
        <Skeleton className="h-64" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
