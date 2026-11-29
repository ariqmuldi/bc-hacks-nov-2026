import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { editorPass } from "@/lib/ai/editor";
import { db } from "@/lib/db";
import {
  assets,
  creators,
  projects,
  tests,
  trendingAudio,
  variants,
  type Asset,
  type Project,
  type Variant,
} from "@/lib/db/schema";
import {
  axisContextFor,
  PlanError,
  planVariants,
  resolveFootage,
  type PlannerClip,
  type PlannerInput,
} from "@/lib/engine/planner";
import { buildVariantMatrix } from "@/lib/engine/axes";
import { newId } from "@/lib/ids";
import { instagramFor } from "@/lib/instagram";
import { enqueue } from "@/lib/jobs/queue";
import { FatalJobError } from "@/lib/jobs/worker";
import { thumbnail } from "@/lib/media/ffmpeg";
import { checkRender } from "@/lib/media/qa";
import { renderCutPlan } from "@/lib/media/render";
import { copyIn, makeWorkDir, moveIn, pathFor, removePrefix } from "@/lib/storage";
import { plural } from "@/lib/utils";
import type { QaCheck } from "@/types/domain";
import { projectAssets } from "./assets";
import { notify } from "./notifications";
import { projectShots } from "./projects";

export async function projectVariants(projectId: string): Promise<Variant[]> {
  return db.select().from(variants).where(eq(variants.projectId, projectId)).orderBy(asc(variants.ordinal));
}

/** A trending track cleared for third-party use, refreshed at most once a day. */
async function trendingTrack(creatorId: string): Promise<{ audioId: string; title: string } | null> {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const cached = await db
    .select()
    .from(trendingAudio)
    .where(and(eq(trendingAudio.creatorId, creatorId), gte(trendingAudio.fetchedAt, dayAgo)))
    .orderBy(desc(trendingAudio.fetchedAt))
    .limit(1);
  if (cached[0]) return { audioId: cached[0].audioId, title: cached[0].title };
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!creator) return null;
  try {
    const tracks = await instagramFor(creator).trendingAudio();
    for (const track of tracks.slice(0, 12)) {
      const values = { title: track.title, artist: track.artist, durationMs: track.durationMs, audioType: track.audioType, fetchedAt: new Date() };
      await db
        .insert(trendingAudio)
        .values({ id: newId("aud"), creatorId, audioId: track.audioId, ...values })
        .onConflictDoUpdate({ target: [trendingAudio.creatorId, trendingAudio.audioId], set: values });
    }
    return tracks[0] ? { audioId: tracks[0].audioId, title: tracks[0].title } : null;
  } catch (error) {
    // Audio is one test axis among several. Without the catalogue, tests run on original audio.
    console.warn("[variants] could not load trending audio", error);
    return null;
  }
}

export async function trendingTracks(creatorId: string) {
  return db
    .select()
    .from(trendingAudio)
    .where(eq(trendingAudio.creatorId, creatorId))
    .orderBy(desc(trendingAudio.fetchedAt))
    .limit(12);
}

function plannerClips(clips: Asset[], shotBeat: Map<string, string>): PlannerClip[] {
  return clips
    // Only clips placed on a shot are used. Anything in the unmatched tray stays out of the cut.
    .filter((asset) => asset.shotId && shotBeat.has(asset.shotId))
    .filter((asset) => asset.status === "ready" && asset.duration && (asset.kind === "a_roll" || asset.kind === "b_roll"))
    .map((asset, index) => ({
      assetId: asset.id,
      kind: asset.kind as "a_roll" | "b_roll",
      duration: asset.duration ?? 0,
      words: asset.transcript?.words ?? [],
      assignedPart: asset.shotId ? (shotBeat.get(asset.shotId) ?? null) : null,
      order: index,
    }));
}

async function plannerInput(project: Project): Promise<PlannerInput | null> {
  if (!project.script) return null;
  const list = await projectShots(project.id);
  const clips = await projectAssets(project.id);
  return {
    script: project.script,
    clips: plannerClips(clips, new Map(list.map((shot) => [shot.id, shot.beat]))),
    count: project.variantCount,
    locked: project.lockedAxes,
    trending: await trendingTrack(project.creatorId),
  };
}

/** What a test of this project could vary right now. Drives the setup form before anything is planned. */
export async function testOptions(project: Project) {
  const input = await plannerInput(project);
  if (!input) return null;
  const footage = resolveFootage(input.script, input.clips);
  if (footage.hookIds.length + footage.beatIds.length === 0) return null;
  return { context: axisContextFor(input, footage), warnings: footage.warnings };
}

/** Starts planning and rendering a fresh set of variants for a project. */
export async function requestVariants(creatorId: string, projectId: string): Promise<void> {
  await enqueue(
    "variants.plan",
    { projectId },
    { creatorId, projectId, dedupeKey: `plan:${projectId}`, maxAttempts: 2 },
  );
}

/** Writes a cut plan per variant, stores them, and queues each one to render. */
export async function planProjectVariants(projectId: string): Promise<void> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return;
  const [test] = await db.select({ id: tests.id }).from(tests).where(eq(tests.projectId, projectId));
  if (test) throw new FatalJobError("This project has already been posted for testing.");
  const input = await plannerInput(project);
  if (!input) throw new FatalJobError("The script isn't ready yet.");

  let plan;
  try {
    // First pass without the editor, to know what is being made.
    const draft = planVariants(input);
    const clips = await projectAssets(projectId);
    const describe = new Map(clips.map((asset) => [asset.id, asset.description ?? asset.filename]));
    const context = axisContextFor(input, draft.footage);
    const matrix = buildVariantMatrix(context, input.count, input.locked, input.script);
    const baseline = draft.variants[0].cutPlan;
    const spanOf = (assetIds: Set<string>) =>
      baseline.audio.reduce(
        (sum, segment) => sum + (segment.kind === "clip" && assetIds.has(segment.assetId) ? segment.out - segment.in : 0),
        0,
      );
    const decisions = await editorPass({
      title: project.title,
      script: input.script,
      hookSeconds: spanOf(new Set([draft.footage.parts.get(`hook:${draft.footage.hookIds[0]}`)?.assetId ?? ""])),
      beats: draft.footage.beatIds.map((id) => {
        const part = draft.footage.parts.get(`beat:${id}`);
        return { id, seconds: part ? Math.max(0.5, part.out - part.in) : 0 };
      }),
      broll: draft.footage.brollPool.map((clip) => ({
        assetId: clip.assetId,
        description: describe.get(clip.assetId) ?? "B-roll",
        seconds: clip.duration,
      })),
      variants: matrix.map((entry, index) => ({ ordinal: index + 1, label: entry.label })),
      needsTight: matrix.some((entry) => entry.axes.length === "tight"),
    });
    plan = decisions ? { ...planVariants({ ...input, decisions }), by: "claude" as const } : { ...draft, by: "offline" as const };
  } catch (error) {
    if (error instanceof PlanError) throw new FatalJobError(error.message);
    throw error;
  }

  const previous = await projectVariants(projectId);
  if (previous.length) {
    await db.delete(variants).where(eq(variants.projectId, projectId));
    await removePrefix(`${project.creatorId}/variants/${projectId}`);
  }
  const rows = plan.variants.map((variant) => ({
    id: newId("var"),
    projectId,
    ordinal: variant.ordinal,
    label: variant.label,
    cutPlan: variant.cutPlan,
    axes: variant.axes,
    changedAxis: variant.changedAxis,
    duration: variant.cutPlan.duration,
    plannedBy: plan.by,
  }));
  await db.insert(variants).values(rows);
  await db.update(projects).set({ status: "editing", updatedAt: new Date() }).where(eq(projects.id, projectId));
  for (const row of rows) {
    await enqueue(
      "variant.render",
      { variantId: row.id },
      { creatorId: project.creatorId, projectId, dedupeKey: `render:${row.id}`, maxAttempts: 2 },
    );
  }
}

/** Renders one variant to a 9:16 MP4 and runs QA on it. A failed check gets one more render, then a flag. */
export async function renderVariant(variantId: string): Promise<void> {
  const [variant] = await db.select().from(variants).where(eq(variants.id, variantId));
  if (!variant || variant.status === "removed") return;
  const [project] = await db.select().from(projects).where(eq(projects.id, variant.projectId));
  if (!project) return;
  await db.update(variants).set({ status: "rendering", error: null }).where(eq(variants.id, variantId));

  const used = new Set<string>();
  for (const segment of variant.cutPlan.video) used.add(segment.assetId);
  for (const segment of variant.cutPlan.audio) if (segment.kind === "clip") used.add(segment.assetId);
  const clips = await db.select().from(assets).where(inArray(assets.id, [...used]));
  const sources = new Map(clips.map((asset) => [asset.id, pathFor(asset.storageKey)]));

  const workDir = await makeWorkDir(`render-${variantId}`);
  try {
    const output = path.join(workDir, "render.mp4");
    let checks: QaCheck[] = [];
    let attempts = 0;
    for (attempts = 1; attempts <= 2; attempts += 1) {
      await renderCutPlan({ plan: variant.cutPlan, sources, output, workDir });
      checks = await checkRender(output, variant.cutPlan);
      if (checks.every((check) => check.ok)) break;
    }
    attempts = Math.min(attempts, 2);
    const ok = checks.every((check) => check.ok);

    const thumbFile = path.join(workDir, "thumb.jpg");
    await thumbnail(output, variant.cutPlan.post.coverAtSec, thumbFile, 540);
    const base = `${project.creatorId}/variants/${project.id}/${variantId}`;
    await copyIn(`${base}/thumb.jpg`, thumbFile);
    await moveIn(`${base}/render.mp4`, output);
    await db
      .update(variants)
      .set({
        status: ok ? "ready" : "flagged",
        renderKey: `${base}/render.mp4`,
        thumbKey: `${base}/thumb.jpg`,
        qa: { ok, attempts, checks },
      })
      .where(and(eq(variants.id, variantId), eq(variants.status, "rendering")));
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
  await finishBatchIfDone(project);
}

/** Called when a render could not be produced at all, after its retries. */
export async function markRenderFailed(variantId: string, message: string): Promise<void> {
  const [variant] = await db
    .update(variants)
    .set({ status: "flagged", error: message.slice(0, 400) })
    .where(eq(variants.id, variantId))
    .returning();
  if (!variant) return;
  const [project] = await db.select().from(projects).where(eq(projects.id, variant.projectId));
  if (project) await finishBatchIfDone(project);
}

async function finishBatchIfDone(project: Project): Promise<void> {
  const all = await projectVariants(project.id);
  if (all.some((variant) => variant.status === "planned" || variant.status === "rendering")) return;
  const [moved] = await db
    .update(projects)
    .set({ status: "review", updatedAt: new Date() })
    .where(and(eq(projects.id, project.id), eq(projects.status, "editing")))
    .returning();
  if (!moved) return;
  const ready = all.filter((variant) => variant.status === "ready").length;
  const flagged = all.filter((variant) => variant.status === "flagged").length;
  await notify(project.creatorId, {
    kind: flagged ? "problem" : "render_done",
    title: `${plural(ready, "variant")} of "${project.title}" ${ready === 1 ? "is" : "are"} ready to review`,
    body: flagged ? `${plural(flagged, "variant")} failed QA and ${flagged === 1 ? "is" : "are"} flagged.` : "Remove any you don't like, then approve the batch.",
    href: `/projects/${project.id}/variants`,
  });
  if (project.kind === "faceless") {
    const { autoApproveFaceless } = await import("./faceless");
    await autoApproveFaceless(project.id);
  }
}

/** Takes a variant out of the batch before approval, or puts it back. */
export async function setVariantRemoved(creatorId: string, variantId: string, removed: boolean): Promise<void> {
  const [row] = await db
    .select({ variant: variants })
    .from(variants)
    .innerJoin(projects, eq(projects.id, variants.projectId))
    .where(and(eq(variants.id, variantId), eq(projects.creatorId, creatorId)));
  if (!row) return;
  const { variant } = row;
  if (removed && (variant.status === "ready" || variant.status === "flagged")) {
    await db.update(variants).set({ status: "removed" }).where(eq(variants.id, variantId));
  } else if (!removed && variant.status === "removed") {
    await db
      .update(variants)
      .set({ status: variant.qa?.ok ? "ready" : "flagged" })
      .where(eq(variants.id, variantId));
  }
}
