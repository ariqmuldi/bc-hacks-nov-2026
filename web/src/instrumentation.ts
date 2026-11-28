/**
 * Starts the background scheduler when the server boots. Skipped during `next build`,
 * on the edge runtime, on Vercel (use the cron endpoint there) and when
 * LOOP_SCHEDULER=false.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.VERCEL || process.env.LOOP_SCHEDULER === "false") return;
  const { startScheduler } = await import("@/lib/services/scheduler");
  startScheduler();
}
