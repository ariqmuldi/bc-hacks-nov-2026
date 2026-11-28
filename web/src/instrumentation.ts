// Runs once when the server starts: applies database migrations and starts the
// background worker, so jobs that were queued before a restart pick up again.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { ensureDatabase } = await import("@/lib/db");
  const { startWorker } = await import("@/lib/jobs/worker");
  try {
    await ensureDatabase();
    startWorker();
  } catch (error) {
    // Keep the server up so the error is visible on the first request instead of a crash loop.
    console.error("[boot] could not prepare the database", error);
  }
}
