import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Clapperboard } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { listProjects } from "@/lib/services/projects";
import { timeAgo } from "@/lib/utils";
import { FORMAT_LABELS } from "@/types/domain";
import { NewProjectForm } from "./_components/new-project-form";
import { PROJECT_STATUS } from "./_components/status";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={6} />}>
      <Projects />
    </Suspense>
  );
}

function hrefFor(id: string, status: string, kind: string): string {
  if (status === "testing" || status === "decided" || status === "pushed") return `/projects/${id}/test`;
  if (status === "editing" || status === "review" || kind === "faceless") return `/projects/${id}/variants`;
  return `/projects/${id}`;
}

async function Projects() {
  const creator = await requireOnboardedCreator();
  const projects = await listProjects(creator.id);
  const now = new Date();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Projects"
        title="One per video"
        actions={<ButtonLink href="/dashboard">Pick from today&apos;s ideas</ButtonLink>}
      >
        A project carries an idea from script to shot list to footage, then to its variants and the
        test that judges them.
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="flex min-w-0 flex-col gap-3" aria-label="Your projects">
          {projects.length === 0 ? (
            <EmptyState icon={<Clapperboard className="size-6" />} title="No projects yet">
              Start one from an idea on the dashboard, or write your own on this page.
            </EmptyState>
          ) : (
            projects.map((project) => {
              const status = PROJECT_STATUS[project.status];
              return (
                <Link key={project.id} href={hrefFor(project.id, project.status, project.kind)} className="group block min-w-0">
                  <Card className="flex flex-col gap-2 p-4 transition-shadow group-hover:shadow-lift sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-base font-medium text-ink">{project.title}</p>
                      <p className="mt-0.5 text-sm text-muted">
                        {project.kind === "faceless" ? "Faceless" : FORMAT_LABELS[project.format]}
                        {project.topic ? ` · ${project.topic}` : ""} · {timeAgo(project.createdAt, now)}
                      </p>
                    </div>
                    <Badge tone={status.tone} className="self-start sm:self-center">
                      {status.label}
                    </Badge>
                  </Card>
                </Link>
              );
            })
          )}
        </section>

        <aside>
          <Card className="p-5">
            <Eyebrow className="mb-4">Start from your own idea</Eyebrow>
            <NewProjectForm />
          </Card>
        </aside>
      </div>
    </div>
  );
}
