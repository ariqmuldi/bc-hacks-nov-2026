// Runs the whole product loop without a browser, against a throwaway data
// folder: onboarding, ideas, a project, sample footage, variants, a simulated
// trial-reel test, a faceless reel and the analytics.
//
//   npm run smoke
//
// Needs FFmpeg. Uses Whisper when it is installed.
import os from "node:os";
import path from "node:path";

process.env.DATA_DIR ??= path.join(os.tmpdir(), `trialcut-smoke-${Date.now()}`);
process.env.TRIALCUT_WORKER = "manual";
process.env.SIMULATED_HOUR_MS ??= "30";

async function main() {
  const { eq } = await import("drizzle-orm");
  const { findOrCreateCreator } = await import("@/lib/auth/accounts");
  const { closeDatabase, db, ensureDatabase } = await import("@/lib/db");
  const schema = await import("@/lib/db/schema");
  const { drainJobs } = await import("@/lib/jobs/worker");
  const onboarding = await import("@/lib/services/onboarding");
  const { todaysIdeas } = await import("@/lib/services/ideas");
  const { createProject, getProject, projectShots, updateTestSetup } = await import("@/lib/services/projects");
  const { addSampleFootage, projectAssets } = await import("@/lib/services/assets");
  const { projectVariants, requestVariants } = await import("@/lib/services/variants");
  const { describeWin, startTest, testView } = await import("@/lib/services/tests");
  const { findings, reelLibrary, repeatCandidates } = await import("@/lib/services/analytics");
  const { generateFaceless } = await import("@/lib/services/faceless");
  const { getProfile } = await import("@/lib/services/profile");
  const { listNotifications } = await import("@/lib/services/notifications");

  const step = (label: string) => console.log(`\n== ${label}`);
  const must = (condition: unknown, message: string) => {
    if (!condition) throw new Error(`Check failed: ${message}`);
  };
  const reload = async (id: string) => (await db.select().from(schema.creators).where(eq(schema.creators.id, id)))[0];

  console.log(`data folder: ${process.env.DATA_DIR}`);
  await ensureDatabase();

  step("Onboarding");
  let creator = await findOrCreateCreator({ email: "smoke@trialcut.local", name: "Smoke Test" });
  await onboarding.connectSimulated(creator.id, "builder");
  await drainJobs();
  creator = await reload(creator.id);
  const library = await reelLibrary(creator.id);
  console.log(`imported ${library.total} reels, median ${creator.medianViews} views, step=${creator.onboardingStep}`);
  must(library.total === 50 && creator.medianViews > 0 && creator.onboardingStep === "questions", "reel import");

  await onboarding.submitAnswers(creator.id, onboarding.suggestedAnswers(creator)!);
  await onboarding.submitCompetitors(creator.id, onboarding.suggestedCompetitors(creator));
  await drainJobs();
  const profile = await getProfile(creator.id);
  console.log(`profile (${profile.generatedBy}): ${profile.voice}`);
  console.log(`topics: ${profile.topics.join(", ")}`);
  must(profile.voice.length > 20 && profile.topics.length > 0, "profile generation");
  await onboarding.completeOnboarding(creator.id);
  await drainJobs();

  step("Ideas");
  const today = await todaysIdeas(creator.id);
  for (const idea of today.ideas) console.log(`- ${idea.title} [${idea.format}] (${idea.sourcePostIds.length} source)`);
  must(today.ideas.length === 5, "five ideas for today");

  step("Project, script and shot list");
  const idea = today.ideas[0];
  let project = await createProject({
    creatorId: creator.id,
    ideaId: idea.id,
    title: idea.title,
    angle: idea.angle,
    topic: idea.topic,
    format: idea.format,
    variantCount: 6,
  });
  await drainJobs();
  project = (await getProject(creator.id, project.id))!;
  const shots = await projectShots(project.id);
  console.log(`script: ${project.script?.hooks.length} hooks, ${project.script?.beats.length} beats; ${shots.length} shots`);
  must(project.script && project.script.hooks.length >= 3 && shots.length > 0, "script and shots");

  step("Footage");
  const added = await addSampleFootage(creator.id, project.id);
  await drainJobs();
  const clips = await projectAssets(project.id);
  const matched = clips.filter((clip) => clip.shotId).length;
  console.log(`${added} clips: ${clips.filter((c) => c.kind === "a_roll").length} A-roll, ${clips.filter((c) => c.kind === "b_roll").length} B-roll, ${matched} matched to shots`);
  must(clips.every((clip) => clip.status === "ready"), "all clips processed");
  must(new Set(clips.filter((clip) => clip.kind === "a_roll").map((clip) => clip.shotId)).size >= 6, "each spoken clip found its own line");
  must(matched >= clips.length - 2, "clips matched to the shot list");

  step("Variants");
  await updateTestSetup(creator.id, project.id, { variantCount: 6, lockedAxes: {} });
  await requestVariants(creator.id, project.id);
  const started = Date.now();
  await drainJobs({ timeoutMs: 15 * 60_000 });
  const variants = await projectVariants(project.id);
  for (const variant of variants) {
    console.log(`#${variant.ordinal} ${variant.label.padEnd(18)} ${variant.status.padEnd(8)} ${variant.duration?.toFixed(1)}s qa=${variant.qa?.checks.filter((c) => !c.ok).map((c) => c.name).join(",") || "ok"}`);
  }
  console.log(`planned and rendered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  must(variants.length === 6 && variants.every((variant) => variant.status === "ready"), "six variants rendered and passed QA");
  must(variants.filter((variant) => variant.changedAxis === "hook").length >= 3, "the test varies the hook most");

  step("Test");
  const test = await startTest(creator.id, project.id);
  must(test, "test created");
  await drainJobs({ includeScheduled: true, timeoutMs: 60_000 });
  project = (await getProject(creator.id, project.id))!;
  const view = (await testView(project))!;
  for (const row of view.rows) {
    console.log(`${row.place}. #${row.variant.ordinal} ${row.variant.label.padEnd(18)} score ${row.score.toFixed(1)} views ${row.latest?.views} skip ${row.latest?.skipRate}`);
  }
  console.log(`status=${view.test.status} decided at ${view.test.decidedAtHours}h: ${view.test.decidedReason}`);
  console.log(`what won: ${describeWin(view, project.script)}`);
  must(view.test.status === "decided" && view.test.winnerVariantId, "winner called");
  must(view.checkpoints.every((checkpoint) => checkpoint.done), "all four check-ins recorded");

  step("Faceless");
  const facelessId = await generateFaceless(creator.id, "text_over_broll");
  await drainJobs({ timeoutMs: 5 * 60_000 });
  const faceless = await projectVariants(facelessId);
  console.log(faceless.map((variant) => `#${variant.ordinal} ${variant.status} ${variant.duration}s`).join(" | "));
  must(faceless.length >= 2 && faceless.every((variant) => variant.status === "ready"), "faceless variants rendered");

  step("Analytics");
  const after = await reelLibrary(creator.id);
  const repeats = await repeatCandidates(creator.id);
  const found = await findings(creator.id);
  console.log(`${after.total} reels in the library, ${repeats.length} worth repeating, ${found.length} findings`);
  const learned = (await getProfile(creator.id)).learnings;
  console.log(`profile learnings: ${learned.map((entry) => entry.text).join(" | ")}`);
  const notes = await listNotifications(creator.id);
  console.log(`notifications: ${notes.map((note) => note.title).join(" | ")}`);
  must(after.total === 56, "trial reels are in the library");
  must(learned.some((entry) => entry.kind === "test_result"), "test result written back to the profile");
  must(notes.some((note) => note.kind === "winner"), "winner notification sent");

  await closeDatabase();
  console.log("\nAll checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
