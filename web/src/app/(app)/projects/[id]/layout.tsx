import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { projectVariants } from "@/lib/services/variants";
import { cn } from "@/lib/utils";
import { FACELESS_LABELS, FORMAT_LABELS } from "@/types/domain";
import { PROJECT_STATUS, STEPS } from "../_components/status";
import { loadProject } from "./_components/load";
import { ProjectTabs } from "./_components/project-tabs";

export default function ProjectLayout({ children, params }: LayoutProps<"/projects/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense
        fallback={
          <div className="flex flex-col gap-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-96 max-w-full" />
            <Skeleton className="h-10 w-80 max-w-full rounded-full" />
          </div>
        }
      >
        <ProjectHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function ProjectHeader({ params }: { params: Promise<{ id: string }> }) {
  const { project } = await loadProject(params);
  const variants = await projectVariants(project.id);
  const status = PROJECT_STATUS[project.status];
  const faceless = project.kind === "faceless";
  return (
    <header className="flex flex-col gap-4">
      <Link
        href={faceless ? "/faceless" : "/projects"}
        className="inline-flex w-fit items-center gap-1 text-sm text-muted transition-colors hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {faceless ? "Faceless" : "Projects"}
      </Link>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl leading-[1.08] tracking-tight text-ink sm:text-4xl">{project.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            <Badge tone="outline">
              {faceless && project.facelessSpec ? FACELESS_LABELS[project.facelessSpec.format] : FORMAT_LABELS[project.format]}
            </Badge>
            {project.topic ? <Badge>{project.topic}</Badge> : null}
          </div>
        </div>
        {faceless ? null : (
          <ol className="flex items-center gap-1.5 text-xs" aria-label="Progress">
            {STEPS.map((step, index) => (
              <li key={step} className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 font-mono tracking-wide uppercase",
                    index < status.step && "bg-wash text-ink-soft",
                    index === status.step && "bg-ink text-paper",
                    index > status.step && "text-muted",
                  )}
                  aria-current={index === status.step ? "step" : undefined}
                >
                  {step}
                </span>
                {index < STEPS.length - 1 ? <span className="h-px w-3 bg-line-strong" aria-hidden /> : null}
              </li>
            ))}
          </ol>
        )}
      </div>
      <ProjectTabs
        id={project.id}
        faceless={faceless}
        counts={{ variants: variants.filter((variant) => variant.status !== "removed").length }}
      />
    </header>
  );
}
