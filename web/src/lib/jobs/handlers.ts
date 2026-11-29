import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { creators, variants, type Job } from "@/lib/db/schema";
import { ingestProject } from "@/lib/services/assets";
import { refreshCompetitors } from "@/lib/services/competitors";
import { prepareDemoProject } from "@/lib/services/demo";
import { generateFaceless, runAutopilot } from "@/lib/services/faceless";
import { generateIdeas } from "@/lib/services/ideas";
import { notify } from "@/lib/services/notifications";
import { importReels } from "@/lib/services/onboarding";
import { generateProfile } from "@/lib/services/profile";
import { writeProjectScript } from "@/lib/services/projects";
import { postTest, runCheckpoint } from "@/lib/services/tests";
import { markRenderFailed, planProjectVariants, renderVariant } from "@/lib/services/variants";
import { dayKey } from "@/lib/utils";
import type { FacelessFormat } from "@/types/domain";
import { enqueue, type JobType } from "./queue";
import { FatalJobError, type JobHandler } from "./worker";

function text(job: Job, key: string): string {
  const value = job.payload[key];
  if (typeof value !== "string" || !value) throw new FatalJobError(`Job ${job.type} is missing "${key}".`);
  return value;
}

/** One handler per kind of background work. Each is safe to run again after a failure. */
export const handlers: Record<JobType, JobHandler> = {
  "onboarding.import": async (job) => {
    await importReels(text(job, "creatorId"));
  },
  "profile.generate": (job) => generateProfile(text(job, "creatorId")),
  "competitors.refresh": (job) => refreshCompetitors(text(job, "creatorId")),
  "ideas.generate": async (job) => {
    const creatorId = text(job, "creatorId");
    const made = await generateIdeas(creatorId, text(job, "date"));
    if (made > 0) {
      await notify(creatorId, {
        kind: "ideas_ready",
        title: `${made} new ideas to film today`,
        body: "Each one is built on a post that is overperforming on an account you track.",
        href: "/dashboard",
      });
    }
  },
  "project.script": (job) => writeProjectScript(text(job, "projectId")),
  "project.ingest": (job) => ingestProject(text(job, "projectId")),
  "variants.plan": (job) => planProjectVariants(text(job, "projectId")),
  "variant.render": (job) => renderVariant(text(job, "variantId")),
  "test.post": (job) => postTest(text(job, "testId")),
  "test.checkpoint": (job) => runCheckpoint(text(job, "testId"), Number(job.payload.hours)),
  "demo.prepare": (job) => prepareDemoProject(text(job, "creatorId"), text(job, "projectId")),
  "faceless.generate": async (job) => {
    const creatorId = text(job, "creatorId");
    const format = typeof job.payload.format === "string" ? (job.payload.format as FacelessFormat) : undefined;
    const projectId = await generateFaceless(creatorId, format);
    await notify(creatorId, {
      kind: "faceless_ready",
      title: "A faceless reel is rendering",
      body: "It needs your approval before it is posted, unless you've turned that off.",
      href: `/faceless?open=${projectId}`,
    });
  },
};

/** Runs once a minute: makes sure each creator's daily work has been queued. */
export async function scheduleDailyWork(): Promise<void> {
  const date = dayKey(new Date());
  const all = await db.select().from(creators).where(eq(creators.onboardingStep, "done"));
  for (const creator of all) {
    // Competitor numbers are refreshed first, so the morning's ideas are built on today's feed.
    await enqueue(
      "competitors.refresh",
      { creatorId: creator.id },
      { creatorId: creator.id, dedupeKey: `refresh:${creator.id}:${date}`, dedupe: "ever" },
    );
    await enqueue(
      "ideas.generate",
      { creatorId: creator.id, date },
      {
        creatorId: creator.id,
        dedupeKey: `ideas:${creator.id}:${date}`,
        dedupe: "ever",
        runAt: new Date(Date.now() + 20_000),
      },
    );
    await runAutopilot(creator);
  }
}

/** Called when a job has used up its retries. */
export async function onJobFailed(job: Job, message: string): Promise<void> {
  if (job.type === "variant.render" && typeof job.payload.variantId === "string") {
    await markRenderFailed(job.payload.variantId, message);
    return;
  }
  if (job.type === "variants.plan" && job.creatorId && job.projectId) {
    const remaining = await db.select({ id: variants.id }).from(variants).where(eq(variants.projectId, job.projectId));
    if (remaining.length === 0) {
      await notify(job.creatorId, {
        kind: "problem",
        title: "The variants couldn't be planned",
        body: message,
        href: `/projects/${job.projectId}/variants`,
      });
    }
  }
}
