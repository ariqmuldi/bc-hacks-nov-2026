import "server-only";
import { getDb } from "@/lib/db/client";
import { runAutomations } from "./automations";
import type { AutomationRunSummary } from "./automations";
import { runDemoSimulator } from "./demo-sim";
import type { DemoSimSummary } from "./demo-sim";

export type TickSummary = { ranAt: string; demo: DemoSimSummary; automations: AutomationRunSummary } | { skipped: string };

type SchedulerState = { running: boolean; timer?: ReturnType<typeof setInterval>; lastSummary?: TickSummary };
const globalForScheduler = globalThis as unknown as { __loopScheduler?: SchedulerState };
const state: SchedulerState = (globalForScheduler.__loopScheduler ??= { running: false });

/**
 * One pass of background work: simulated demo traffic first (so automations see it),
 * then the automation engine. Used by the in-process timer and by the cron endpoint.
 * Overlapping calls in the same process are skipped.
 */
export async function tick(now: Date = new Date()): Promise<TickSummary> {
  if (state.running) return { skipped: "A run is already in progress." };
  state.running = true;
  try {
    const db = await getDb();
    const demo = await runDemoSimulator(db, now);
    const automations = await runAutomations(db, now);
    state.lastSummary = { ranAt: now.toISOString(), demo, automations };
    return state.lastSummary;
  } finally {
    state.running = false;
  }
}

export function lastTick(): TickSummary | undefined {
  return state.lastSummary;
}

/**
 * Runs `tick` every minute inside the server process. This suits `next dev`, `next
 * start` and any long-lived server. On serverless platforms nothing stays running,
 * so schedule GET /api/cron/automations instead (see web/README.md).
 */
export function startScheduler(intervalMs = 60_000): void {
  if (state.timer) return;
  const run = () => {
    tick().catch((error: unknown) => console.error("[loop] scheduled run failed", error));
  };
  state.timer = setInterval(run, intervalMs);
  // Don't keep the process alive just for the timer.
  state.timer.unref?.();
  setTimeout(run, 8_000).unref?.();
}
