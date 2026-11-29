import "server-only";
import { and, asc, eq, lte } from "drizzle-orm";
import { db, ensureDatabase } from "@/lib/db";
import { jobs, type Job } from "@/lib/db/schema";
import { env } from "@/lib/env";

// A small durable queue on top of the jobs table. Jobs survive restarts, retry
// with backoff, and can be scheduled for later (`run_at`). The worker runs in
// the web server process, so there is nothing extra to start locally. Moving to
// a hosted queue such as Inngest means replacing this file and `enqueue`; the
// handlers in handlers.ts stay the same.

/** Thrown by a handler when retrying cannot help. */
export class FatalJobError extends Error {}

export type JobHandler = (job: Job) => Promise<void>;

type WorkerState = {
  started: boolean;
  ticking: boolean;
  running: Map<string, number>;
  lastSchedule: number;
  // Hot reload swaps these for the newest code without restarting the loop.
  run: (job: Job) => Promise<void>;
  schedule: () => Promise<void>;
  failed: (job: Job, message: string) => Promise<void>;
};

const globals = globalThis as unknown as { __trialcutWorker?: WorkerState };

const TICK_MS = 400;
const SCHEDULE_MS = 60_000;

function concurrencyFor(type: string): number {
  if (type === "variant.render") return env.renderConcurrency;
  if (type === "project.ingest" || type === "variants.plan") return 2;
  return 4;
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}

async function runJob(job: Job): Promise<void> {
  const { handlers } = await import("./handlers");
  const handler = (handlers as Record<string, JobHandler | undefined>)[job.type];
  if (!handler) throw new FatalJobError(`No handler for job type "${job.type}".`);
  await handler(job);
}

async function runSchedule(): Promise<void> {
  const { scheduleDailyWork } = await import("./handlers");
  await scheduleDailyWork();
}

async function reportFailure(job: Job, message: string): Promise<void> {
  const { onJobFailed } = await import("./handlers");
  await onJobFailed(job, message);
}

async function execute(state: WorkerState, job: Job): Promise<void> {
  try {
    await state.run(job);
    await db
      .update(jobs)
      .set({ status: "done", finishedAt: new Date(), lastError: null })
      .where(eq(jobs.id, job.id));
  } catch (error) {
    const message = describe(error);
    const retry = !(error instanceof FatalJobError) && job.attempts < job.maxAttempts;
    console.error(`[jobs] ${job.type} ${job.id} failed (attempt ${job.attempts}): ${message}`);
    if (retry) {
      const backoff = Math.min(60_000, 2_000 * 2 ** job.attempts);
      await db
        .update(jobs)
        .set({ status: "queued", runAt: new Date(Date.now() + backoff), lastError: message })
        .where(eq(jobs.id, job.id));
    } else {
      await db
        .update(jobs)
        .set({ status: "failed", finishedAt: new Date(), lastError: message })
        .where(eq(jobs.id, job.id));
      await state.failed(job, message).catch((inner: unknown) => {
        console.error(`[jobs] failure hook for ${job.id} threw: ${describe(inner)}`);
      });
    }
  } finally {
    state.running.set(job.type, Math.max(0, (state.running.get(job.type) ?? 1) - 1));
  }
}

/** Claims and starts every due job there is capacity for. Returns how many it started. */
async function tick(state: WorkerState): Promise<number> {
  if (state.ticking) return 0;
  state.ticking = true;
  let started = 0;
  try {
    const due = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.status, "queued"), lte(jobs.runAt, new Date())))
      .orderBy(asc(jobs.runAt), asc(jobs.createdAt))
      .limit(25);
    for (const job of due) {
      const active = state.running.get(job.type) ?? 0;
      if (active >= concurrencyFor(job.type)) continue;
      const [claimed] = await db
        .update(jobs)
        .set({ status: "running", startedAt: new Date(), attempts: job.attempts + 1 })
        .where(and(eq(jobs.id, job.id), eq(jobs.status, "queued")))
        .returning();
      if (!claimed) continue;
      state.running.set(job.type, active + 1);
      started += 1;
      void execute(state, claimed);
    }
    if (Date.now() - state.lastSchedule > SCHEDULE_MS) {
      state.lastSchedule = Date.now();
      void state.schedule().catch((error: unknown) => {
        console.error(`[jobs] scheduler failed: ${describe(error)}`);
      });
    }
  } catch (error) {
    console.error(`[jobs] tick failed: ${describe(error)}`);
  } finally {
    state.ticking = false;
  }
  return started;
}

function getState(): WorkerState {
  const state = (globals.__trialcutWorker ??= {
    started: false,
    ticking: false,
    running: new Map(),
    lastSchedule: 0,
    run: runJob,
    schedule: runSchedule,
    failed: reportFailure,
  });
  state.run = runJob;
  state.schedule = runSchedule;
  state.failed = reportFailure;
  return state;
}

/** Starts the background loop once per process. Calling it again is harmless. */
export function startWorker(): void {
  const state = getState();
  if (state.started || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.TRIALCUT_WORKER === "manual") return;
  state.started = true;
  void (async () => {
    await ensureDatabase();
    // Anything still marked running was cut off by a restart. Put it back in line.
    await db.update(jobs).set({ status: "queued" }).where(eq(jobs.status, "running"));
    const timer = setInterval(() => void tick(state), TICK_MS);
    timer.unref?.();
  })().catch((error: unknown) => {
    state.started = false;
    console.error(`[jobs] worker failed to start: ${describe(error)}`);
  });
}

/**
 * Runs due jobs until none are queued or running. For scripts and tests, which
 * set TRIALCUT_WORKER=manual so the timer above stays off.
 */
export async function drainJobs(options: { timeoutMs?: number; includeScheduled?: boolean } = {}): Promise<void> {
  const state = getState();
  state.lastSchedule = Date.now();
  const deadline = Date.now() + (options.timeoutMs ?? 10 * 60_000);
  for (;;) {
    await tick(state);
    const active = [...state.running.values()].reduce((sum, count) => sum + count, 0);
    const waiting = await db
      .select({ id: jobs.id, runAt: jobs.runAt })
      .from(jobs)
      .where(eq(jobs.status, "queued"));
    const due = options.includeScheduled
      ? waiting
      : waiting.filter((job) => job.runAt.getTime() <= Date.now() + 5_000);
    if (active === 0 && due.length === 0) return;
    if (Date.now() > deadline) throw new Error("Timed out waiting for background jobs.");
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}
