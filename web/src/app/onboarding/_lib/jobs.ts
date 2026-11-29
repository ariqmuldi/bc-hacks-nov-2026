import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { jobs } from "@/lib/db/schema";
import { activeCreatorJobs, type JobType } from "@/lib/jobs/queue";

export type BackgroundState =
  /** Queued or running. `lastError` is set when an earlier try failed and it is being retried. */
  | { status: "working"; lastError: string | null }
  /** Out of retries, never started, or finished without doing what the step is waiting for. */
  | { status: "stuck"; lastError: string | null };

// A finished job and the page that is waiting on it are read a moment apart.
// Give the result this long to show up before calling the step stuck.
const SETTLE_MS = 5000;

/**
 * Where a creator's background step stands, for the onboarding screens that
 * wait on one: still working, or stuck and in need of a retry.
 */
export async function backgroundState(creatorId: string, type: JobType): Promise<BackgroundState> {
  const active = await activeCreatorJobs(creatorId, [type]);
  if (active[0]) return { status: "working", lastError: active[0].lastError };

  const [latest] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.creatorId, creatorId), eq(jobs.type, type)))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  if (!latest || latest.status === "failed") return { status: "stuck", lastError: latest?.lastError ?? null };

  const finishedAt = latest.finishedAt?.getTime() ?? latest.createdAt.getTime();
  return Date.now() - finishedAt < SETTLE_MS
    ? { status: "working", lastError: null }
    : { status: "stuck", lastError: null };
}
