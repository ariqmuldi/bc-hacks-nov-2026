import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { jobs, type Job } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import type { JobStatus } from "@/types/domain";
import { startWorker } from "./worker";

export type JobType =
  | "onboarding.import"
  | "profile.generate"
  | "competitors.refresh"
  | "ideas.generate"
  | "project.script"
  | "project.ingest"
  | "variants.plan"
  | "variant.render"
  | "test.post"
  | "test.checkpoint"
  | "faceless.generate"
  | "demo.prepare";

export type EnqueueOptions = {
  runAt?: Date;
  /** Skip the job if one with this key is already queued or running. */
  dedupeKey?: string;
  /** "ever" also skips when a job with this key has already finished. */
  dedupe?: "active" | "ever";
  creatorId?: string;
  projectId?: string;
  maxAttempts?: number;
};

/** Adds a background job. Returns its id, or null if an equivalent job already exists. */
export async function enqueue(
  type: JobType,
  payload: Record<string, unknown>,
  options: EnqueueOptions = {},
): Promise<string | null> {
  if (options.dedupeKey) {
    const statuses: JobStatus[] =
      options.dedupe === "ever" ? ["queued", "running", "done"] : ["queued", "running"];
    const existing = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.dedupeKey, options.dedupeKey), inArray(jobs.status, statuses)))
      .limit(1);
    if (existing[0]) return null;
  }
  const id = newId("job");
  await db.insert(jobs).values({
    id,
    type,
    payload,
    runAt: options.runAt ?? new Date(),
    dedupeKey: options.dedupeKey ?? null,
    creatorId: options.creatorId ?? null,
    projectId: options.projectId ?? null,
    maxAttempts: options.maxAttempts ?? 3,
  });
  startWorker();
  return id;
}

export async function setJobProgress(jobId: string, progress: string): Promise<void> {
  await db.update(jobs).set({ progress }).where(eq(jobs.id, jobId));
}

/** Jobs that are waiting or running for a project, newest first. Drives the live progress UI. */
export async function activeProjectJobs(projectId: string): Promise<Job[]> {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.projectId, projectId), inArray(jobs.status, ["queued", "running"])))
    .orderBy(desc(jobs.createdAt));
}

export async function activeCreatorJobs(creatorId: string, types: JobType[]): Promise<Job[]> {
  return db
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.creatorId, creatorId),
        inArray(jobs.type, types),
        inArray(jobs.status, ["queued", "running"]),
      ),
    )
    .orderBy(desc(jobs.createdAt));
}

/** The most recent failure of a kind of job for a project, if its latest run failed. */
export async function lastFailedJob(projectId: string, type: JobType): Promise<Job | null> {
  const [latest] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.projectId, projectId), eq(jobs.type, type)))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  return latest?.status === "failed" ? latest : null;
}
