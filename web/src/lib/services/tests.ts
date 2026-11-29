import "server-only";
import { and, asc, desc, eq, gte, inArray, like } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  creators,
  jobs,
  metricSnapshots,
  projects,
  reels,
  tests,
  trialPosts,
  variants,
  type Creator,
  type MetricSnapshot,
  type Project,
  type Test,
  type TrialPost,
  type Variant,
} from "@/lib/db/schema";
import { axisValueLabel } from "@/lib/engine/axes";
import { decide, METRIC_LABELS, rank, type Scored } from "@/lib/engine/scoring";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { instagramFor } from "@/lib/instagram";
import { enqueue } from "@/lib/jobs/queue";
import { FatalJobError } from "@/lib/jobs/worker";
import { publicUrl } from "@/lib/storage";
import { plural } from "@/lib/utils";
import {
  AXIS_LABELS,
  CHECKPOINT_HOURS,
  type AxisKey,
  type HookType,
  type MetricTotals,
  type PrimaryMetric,
  type Script,
} from "@/types/domain";
import { notify } from "./notifications";
import { addLearning } from "./profile";

const HOUR_MS = 60 * 60 * 1000;

function hookTypeOf(variant: Variant, script: Script | null): HookType | null {
  if (!variant.axes.hook.startsWith("script:")) return null;
  return script?.hooks.find((hook) => `script:${hook.id}` === variant.axes.hook)?.type ?? null;
}

function totals(snapshot: MetricSnapshot): MetricTotals {
  return {
    views: snapshot.views,
    reach: snapshot.reach,
    likes: snapshot.likes,
    comments: snapshot.comments,
    shares: snapshot.shares,
    saves: snapshot.saves,
    skipRate: snapshot.skipRate,
    watchTimeSec: snapshot.watchTime,
  };
}

/** Approves the batch: every ready variant is posted as a trial reel and the test begins. */
export async function startTest(creatorId: string, projectId: string): Promise<Test | null> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.creatorId, creatorId)));
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!project || !creator) return null;
  const [existing] = await db.select().from(tests).where(eq(tests.projectId, projectId));
  if (existing) return existing;

  const approved = (await db.select().from(variants).where(eq(variants.projectId, projectId))).filter(
    (variant) => variant.status === "ready",
  );
  if (approved.length === 0) return null;

  const live = creator.igMode === "live" && Boolean(env.meta);
  const [test] = await db
    .insert(tests)
    .values({
      id: newId("test"),
      projectId,
      creatorId,
      metric: creator.settings.primaryMetric,
      hourMs: live ? HOUR_MS : env.simulatedHourMs,
      simulated: !live,
    })
    .returning();
  await db
    .update(variants)
    .set({ status: "approved" })
    .where(inArray(variants.id, approved.map((variant) => variant.id)));
  await db.insert(trialPosts).values(
    approved.map((variant) => ({
      id: newId("tp"),
      testId: test.id,
      variantId: variant.id,
      // Faceless reels never reach the main feed without a tap, whatever the account default is.
      graduationStrategy: project.kind === "faceless" ? ("MANUAL" as const) : creator.settings.graduationStrategy,
    })),
  );
  await db.update(projects).set({ status: "testing", updatedAt: new Date() }).where(eq(projects.id, projectId));
  await enqueue("test.post", { testId: test.id }, { creatorId, projectId, dedupeKey: `post:${test.id}`, maxAttempts: 2 });
  return test;
}

/**
 * Posts every approved variant as a trial reel, one after another so they all
 * land in a short window and time of day doesn't skew the result, then
 * schedules the insight check-ins.
 */
export async function postTest(testId: string): Promise<void> {
  const [test] = await db.select().from(tests).where(eq(tests.id, testId));
  if (!test || test.status !== "posting") return;
  const [project] = await db.select().from(projects).where(eq(projects.id, test.projectId));
  const [creator] = await db.select().from(creators).where(eq(creators.id, test.creatorId));
  if (!project || !creator) return;
  const client = instagramFor(creator);
  const posts = await db.select().from(trialPosts).where(eq(trialPosts.testId, testId));
  const byId = new Map(
    (await db.select().from(variants).where(eq(variants.projectId, project.id))).map((variant) => [variant.id, variant]),
  );

  for (const post of posts) {
    if (post.status === "published") continue;
    const variant = byId.get(post.variantId);
    if (!variant?.renderKey) continue;
    try {
      const music = variant.cutPlan.music;
      const result = await client.publishTrialReel({
        videoUrl: client.mode === "live" ? publicUrl(variant.renderKey) : null,
        caption: variant.cutPlan.post.caption,
        coverAtMs: variant.cutPlan.post.coverAtSec * 1000,
        graduationStrategy: post.graduationStrategy,
        audio:
          music.source === "instagram_audio"
            ? { audioId: music.audioId, audioVolume: music.audioVolume, videoVolume: music.videoVolume }
            : null,
        reference: post.id,
      });
      const postedAt = new Date();
      await db
        .update(trialPosts)
        .set({
          status: "published",
          igContainerId: result.igContainerId,
          igMediaId: result.igMediaId,
          permalink: result.permalink,
          postedAt,
          error: null,
        })
        .where(eq(trialPosts.id, post.id));
      await db.update(variants).set({ status: "posted" }).where(eq(variants.id, variant.id));
      // Trial reels belong in the reel library too.
      await db
        .insert(reels)
        .values({
          id: newId("reel"),
          creatorId: creator.id,
          igMediaId: result.igMediaId,
          caption: variant.cutPlan.post.caption,
          permalink: result.permalink,
          thumbnailUrl: variant.thumbKey ? `/api/files/${variant.thumbKey}` : null,
          durationSec: variant.duration,
          postedAt,
          isTrial: true,
          variantId: variant.id,
          projectId: project.id,
          format: project.format,
          topic: project.topic,
          hookType: hookTypeOf(variant, project.script),
        })
        .onConflictDoNothing();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Instagram rejected the post.";
      console.error(`[tests] posting variant ${variant.ordinal} failed: ${message}`);
      await db.update(trialPosts).set({ status: "failed", error: message.slice(0, 400) }).where(eq(trialPosts.id, post.id));
    }
  }

  const after = await db.select().from(trialPosts).where(eq(trialPosts.testId, testId));
  const published = after.filter((post) => post.status === "published");
  if (published.length === 0) {
    // Nothing went out, so undo the approval. The batch can be approved again once the cause is fixed.
    const reason = after.find((post) => post.error)?.error ?? "None of the variants could be posted.";
    await db.delete(tests).where(eq(tests.id, testId));
    await db
      .update(variants)
      .set({ status: "ready" })
      .where(and(eq(variants.projectId, project.id), eq(variants.status, "approved")));
    await db.update(projects).set({ status: "review", updatedAt: new Date() }).where(eq(projects.id, project.id));
    await notify(creator.id, {
      kind: "problem",
      title: `Couldn't post "${project.title}" for testing`,
      body: reason,
      href: `/projects/${project.id}/variants`,
    });
    throw new FatalJobError(reason);
  }

  const postedAt = new Date();
  await db.update(tests).set({ status: "running", postedAt, error: null }).where(eq(tests.id, testId));
  for (const hours of CHECKPOINT_HOURS) {
    await enqueue(
      "test.checkpoint",
      { testId, hours },
      {
        creatorId: creator.id,
        projectId: project.id,
        runAt: new Date(postedAt.getTime() + hours * test.hourMs),
        dedupeKey: `checkpoint:${testId}:${hours}`,
        dedupe: "ever",
        maxAttempts: 4,
      },
    );
  }
  await notify(creator.id, {
    kind: "test_posted",
    title: `${plural(published.length, "trial reel")} posted for "${project.title}"`,
    body: "They are being shown to people who don't follow you. The first numbers arrive in an hour.",
    href: `/projects/${project.id}/test`,
  });
}

/** One insight check-in: pull metrics for every trial reel, store them, and call the winner if it is time. */
export async function runCheckpoint(testId: string, hours: number): Promise<void> {
  const [test] = await db.select().from(tests).where(eq(tests.id, testId));
  if (!test || test.status === "failed" || test.status === "posting") return;
  const [project] = await db.select().from(projects).where(eq(projects.id, test.projectId));
  const [creator] = await db.select().from(creators).where(eq(creators.id, test.creatorId));
  if (!project || !creator) return;
  const client = instagramFor(creator);
  const posts = (await db.select().from(trialPosts).where(eq(trialPosts.testId, testId))).filter(
    (post) => post.status === "published" && post.igMediaId,
  );
  const byId = new Map(
    (await db.select().from(variants).where(eq(variants.projectId, project.id))).map((variant) => [variant.id, variant]),
  );

  const rows: Scored[] = [];
  for (const post of posts) {
    const variant = byId.get(post.variantId);
    if (!variant) continue;
    const metrics = await client.insights(post.igMediaId as string, {
      seed: post.id,
      hours,
      axes: variant.axes,
      hookType: hookTypeOf(variant, project.script),
      durationSec: variant.duration ?? variant.cutPlan.duration,
      baselineViews: creator.medianViews,
    });
    const values = {
      takenAt: new Date(),
      views: metrics.views,
      reach: metrics.reach,
      skipRate: metrics.skipRate,
      watchTime: metrics.watchTimeSec,
      likes: metrics.likes,
      comments: metrics.comments,
      shares: metrics.shares,
      saves: metrics.saves,
    };
    await db
      .insert(metricSnapshots)
      .values({ id: newId("ms"), trialPostId: post.id, hours, ...values })
      .onConflictDoUpdate({ target: [metricSnapshots.trialPostId, metricSnapshots.hours], set: values });
    await db
      .update(reels)
      .set({
        views: metrics.views,
        reach: metrics.reach,
        likes: metrics.likes,
        comments: metrics.comments,
        shares: metrics.shares,
        saves: metrics.saves,
        skipRate: metrics.skipRate,
        watchTimeSec: metrics.watchTimeSec,
      })
      .where(and(eq(reels.creatorId, creator.id), eq(reels.variantId, variant.id)));
    rows.push({ id: variant.id, metrics });
  }

  if (test.status !== "running" || rows.length === 0) return;
  const decision = decide(rows, test.metric, hours, creator.medianViews);
  if (!decision) return;
  await declareWinner(test, project, creator, decision.winnerId, hours, decision.reason);
}

async function declareWinner(
  test: Test,
  project: Project,
  creator: Creator,
  winnerId: string,
  hours: number,
  reason: string,
): Promise<void> {
  const [updated] = await db
    .update(tests)
    .set({ status: "decided", winnerVariantId: winnerId, decidedAt: new Date(), decidedAtHours: hours, decidedReason: reason })
    .where(and(eq(tests.id, test.id), eq(tests.status, "running")))
    .returning();
  if (!updated) return;
  await db.update(projects).set({ status: "decided", updatedAt: new Date() }).where(eq(projects.id, project.id));

  const view = await testView(project);
  const winner = view?.rows.find((row) => row.variant.id === winnerId);
  if (!view || !winner) return;
  const what = describeWin(view, project.script);

  await notify(creator.id, {
    kind: "winner",
    title: `Variant ${winner.variant.ordinal} won. Tap to share to your followers.`,
    body: `"${project.title}": ${what}`,
    href: `/projects/${project.id}/test`,
    externalUrl: winner.post.permalink,
    email: true,
  });
  // The result goes back into the profile, so tomorrow's ideas and edits lean towards what just won.
  await addLearning(creator.id, { kind: "test_result", text: `Test of "${project.title}" (${project.topic}): ${what}`, projectId: project.id });
}

export type TestRow = {
  variant: Variant;
  post: TrialPost;
  snapshots: MetricSnapshot[];
  latest: MetricSnapshot | null;
  score: number;
  value: number;
  place: number;
};

export type TestView = {
  test: Test;
  rows: TestRow[];
  /** The latest check-in that has numbers. */
  hours: number | null;
  checkpoints: Array<{ hours: number; done: boolean; dueAt: Date | null }>;
  failedPosts: TrialPost[];
  /** When this view was read, for showing how long until the next check-in. */
  asOf: Date;
};

/** Everything the test screen shows: variants ranked on the chosen metric, with their history. */
export async function testView(project: Project): Promise<TestView | null> {
  const [test] = await db.select().from(tests).where(eq(tests.projectId, project.id));
  if (!test) return null;
  const posts = await db.select().from(trialPosts).where(eq(trialPosts.testId, test.id));
  const list = await db.select().from(variants).where(eq(variants.projectId, project.id)).orderBy(asc(variants.ordinal));
  const byId = new Map(list.map((variant) => [variant.id, variant]));
  const snapshots = posts.length
    ? await db
        .select()
        .from(metricSnapshots)
        .where(inArray(metricSnapshots.trialPostId, posts.map((post) => post.id)))
        .orderBy(asc(metricSnapshots.hours))
    : [];

  const doneHours = [...new Set(snapshots.map((snapshot) => snapshot.hours))].sort((a, b) => a - b);
  const hours = doneHours.length ? doneHours[doneHours.length - 1] : null;
  // Once a winner is called the ranking stays as it was at that check-in, unless later numbers exist.
  const published = posts.filter((post) => post.status === "published");
  const scored: Scored[] = [];
  const latestOf = new Map<string, MetricSnapshot>();
  for (const post of published) {
    const mine = snapshots.filter((snapshot) => snapshot.trialPostId === post.id);
    const latest = mine[mine.length - 1];
    if (latest) {
      latestOf.set(post.id, latest);
      scored.push({ id: post.variantId, metrics: totals(latest) });
    }
  }
  const ranking = rank(scored, test.metric);
  const placeOf = new Map(ranking.map((entry, index) => [entry.id, { ...entry, place: index + 1 }]));

  const rows: TestRow[] = published
    .map((post) => {
      const variant = byId.get(post.variantId);
      if (!variant) return null;
      const ranked = placeOf.get(variant.id);
      return {
        variant,
        post,
        snapshots: snapshots.filter((snapshot) => snapshot.trialPostId === post.id),
        latest: latestOf.get(post.id) ?? null,
        score: ranked?.score ?? 0,
        value: ranked?.value ?? 0,
        place: ranked?.place ?? published.length,
      };
    })
    .filter((row): row is TestRow => row !== null)
    .sort((a, b) => a.place - b.place || a.variant.ordinal - b.variant.ordinal);

  return {
    test,
    rows,
    hours,
    checkpoints: CHECKPOINT_HOURS.map((mark) => ({
      hours: mark,
      done: doneHours.includes(mark),
      dueAt: test.postedAt ? new Date(test.postedAt.getTime() + mark * test.hourMs) : null,
    })),
    failedPosts: posts.filter((post) => post.status === "failed"),
    asOf: new Date(),
  };
}

export type AxisResult = { axis: AxisKey; label: string; variantId: string; ordinal: number; delta: number };

/** How each single change did against the baseline, as a share: +0.38 is 38% better. */
export function axisResults(view: TestView, script: Script | null): AxisResult[] {
  const baseline = view.rows.find((row) => row.variant.changedAxis === null && row.variant.ordinal === 1);
  if (!baseline || baseline.value <= 0) return [];
  return view.rows
    .filter((row) => row.variant.changedAxis && row.latest)
    .map((row) => {
      const axis = row.variant.changedAxis as AxisKey;
      return {
        axis,
        label: axisValueLabel(axis, row.variant.axes[axis], script, "short"),
        variantId: row.variant.id,
        ordinal: row.variant.ordinal,
        delta: row.value / baseline.value - 1,
      };
    })
    .sort((a, b) => b.delta - a.delta);
}

/** One sentence on what won and by how much. */
export function describeWin(view: TestView, script: Script | null): string {
  const winner = view.rows.find((row) => row.variant.id === view.test.winnerVariantId) ?? view.rows[0];
  if (!winner) return "No result yet.";
  const metric = METRIC_LABELS[view.test.metric].toLowerCase();
  const baseline = view.rows.find((row) => row.variant.ordinal === 1);
  const axis = winner.variant.changedAxis as AxisKey | null;
  if (!axis) {
    return winner.variant.ordinal === 1
      ? `the baseline cut held up. None of the changes beat it on ${metric}.`
      : `${winner.variant.label} won on ${metric}.`;
  }
  const change = `${AXIS_LABELS[axis].toLowerCase()} (${axisValueLabel(axis, winner.variant.axes[axis], script, "short").toLowerCase()})`;
  if (!baseline || baseline.value <= 0 || baseline.variant.id === winner.variant.id) {
    return `the ${change} variant won on ${metric}.`;
  }
  const delta = Math.round((winner.value / baseline.value - 1) * 100);
  return `changing the ${change} won, ${delta}% ahead of the baseline on ${metric}.`;
}

/** Simulated tests only: brings the next check-in forward to now. */
export async function fastForward(creatorId: string, testId: string): Promise<boolean> {
  const [test] = await db.select().from(tests).where(and(eq(tests.id, testId), eq(tests.creatorId, creatorId)));
  if (!test?.simulated) return false;
  const [next] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, "queued"), like(jobs.dedupeKey, `checkpoint:${testId}:%`)))
    .orderBy(asc(jobs.runAt))
    .limit(1);
  if (!next) return false;
  await db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.id, next.id));
  return true;
}

/** Switches the metric the test is judged on. If a winner was already called, it is called again on the new metric. */
export async function setTestMetric(creatorId: string, testId: string, metric: PrimaryMetric): Promise<void> {
  const [test] = await db.select().from(tests).where(and(eq(tests.id, testId), eq(tests.creatorId, creatorId)));
  if (!test || test.metric === metric || test.status === "pushed") return;
  await db.update(tests).set({ metric }).where(eq(tests.id, testId));
  if (test.status !== "decided") return;
  const [project] = await db.select().from(projects).where(eq(projects.id, test.projectId));
  if (!project) return;
  const view = await testView(project);
  const leader = view?.rows[0];
  if (!leader || leader.variant.id === test.winnerVariantId) return;
  await db
    .update(tests)
    .set({
      winnerVariantId: leader.variant.id,
      decidedReason: `Leading on ${METRIC_LABELS[metric].toLowerCase()} after you switched the metric.`,
    })
    .where(eq(tests.id, testId));
}

/**
 * Records that the creator shared the winner with their followers. Meta's API
 * can't graduate a trial reel, so this follows the one tap in the Instagram app.
 */
export async function markPushed(creatorId: string, testId: string): Promise<void> {
  const [test] = await db.select().from(tests).where(and(eq(tests.id, testId), eq(tests.creatorId, creatorId)));
  if (!test?.winnerVariantId || test.status !== "decided") return;
  await db.update(tests).set({ status: "pushed", pushedAt: new Date() }).where(eq(tests.id, testId));
  await db
    .update(trialPosts)
    .set({ graduated: true })
    .where(and(eq(trialPosts.testId, testId), eq(trialPosts.variantId, test.winnerVariantId)));
  await db
    .update(reels)
    .set({ isTrial: false })
    .where(and(eq(reels.creatorId, creatorId), eq(reels.variantId, test.winnerVariantId)));
  await db.update(projects).set({ status: "pushed", updatedAt: new Date() }).where(eq(projects.id, test.projectId));
}

export type TestSummary = { test: Test; project: Project; view: TestView | null };

/** Tests from the last few days, for the "yesterday's tests" strip on the dashboard. */
export async function recentTests(creatorId: string, days = 4): Promise<TestSummary[]> {
  const since = new Date(Date.now() - days * 24 * HOUR_MS);
  const rows = await db
    .select({ test: tests, project: projects })
    .from(tests)
    .innerJoin(projects, eq(projects.id, tests.projectId))
    .where(and(eq(tests.creatorId, creatorId), gte(tests.createdAt, since)))
    .orderBy(desc(tests.createdAt))
    .limit(6);
  const summaries: TestSummary[] = [];
  for (const row of rows) summaries.push({ ...row, view: await testView(row.project) });
  return summaries;
}
