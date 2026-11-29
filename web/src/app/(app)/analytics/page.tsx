import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { PageHeader, Skeleton } from "@/components/ui/misc";
import { FindingsSection } from "./_components/findings-section";
import { LibrarySection } from "./_components/library-section";
import { RepeatSection } from "./_components/repeat-section";

export const metadata: Metadata = { title: "Analytics" };

// The header and section titles are static. Each section reads the session
// and its own data behind its own boundary, so they stream in independently.
export default function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  return (
    <div className="flex flex-col gap-12">
      <PageHeader eyebrow="Analytics" title="What should you make more of?">
        Rules drawn from your finished tests, reels worth a follow-up, and every reel on the account measured
        against your own median.
      </PageHeader>

      <Section
        id="working"
        title="What's working"
        description="Short findings from your test history. Each one links to the tests behind it and updates as new tests finish."
      >
        <Suspense fallback={<CardsSkeleton columns="md:grid-cols-2" count={2} />}>
          <FindingsSection />
        </Suspense>
      </Section>

      <Section
        id="repeat"
        title="Repeat this"
        description="Reels at 2x your median or better. Either button starts a project with the script ready."
      >
        <Suspense fallback={<CardsSkeleton columns="sm:grid-cols-2 xl:grid-cols-3" count={3} />}>
          <RepeatSection />
        </Suspense>
      </Section>

      <Section
        id="library"
        title="Reel library"
        description="Trial reels and main feed reels together. The multiple is a reel's views divided by your median, so a 2x reel stands out."
      >
        <Suspense
          fallback={
            <div className="flex flex-col gap-4">
              <Skeleton className="h-24" />
              <Skeleton className="h-80" />
            </div>
          }
        >
          <LibrarySection searchParams={searchParams} />
        </Suspense>
      </Section>
    </div>
  );
}

type SectionProps = { id: string; title: string; description: string; children: ReactNode };

function Section({ id, title, description, children }: SectionProps) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex scroll-mt-6 flex-col gap-5" id={id}>
      <div>
        <h2 id={`${id}-title`} className="font-display text-3xl leading-tight tracking-tight text-ink">
          {title}
        </h2>
        <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

function CardsSkeleton({ columns, count }: { columns: string; count: number }) {
  return (
    <div className={`grid gap-4 ${columns}`} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_unused, index) => (
        <Skeleton key={index} className="h-40" />
      ))}
    </div>
  );
}
