import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { matchFootage } from "@/lib/ai/editor";
import { db } from "@/lib/db";
import { assets, projects, shots, type Asset, type Shot } from "@/lib/db/schema";
import { alignText, textOverlap } from "@/lib/engine/align";
import { lineForShot } from "@/lib/engine/parts";
import { newId } from "@/lib/ids";
import { enqueue } from "@/lib/jobs/queue";
import { probe, thumbnail } from "@/lib/media/ffmpeg";
import { generateSampleFootage, SAMPLE_BROLL_LABELS } from "@/lib/media/sample";
import { estimateTranscript, transcribe } from "@/lib/media/transcribe";
import { copyIn, makeWorkDir, moveIn, pathFor, removePrefix } from "@/lib/storage";
import type { Script } from "@/types/domain";
import { getProject, projectShots } from "./projects";

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm"]);

export function isVideoFilename(filename: string): boolean {
  return VIDEO_EXTENSIONS.has(path.extname(filename).toLowerCase());
}

export function safeFilename(filename: string): string {
  const base = path.basename(filename).replace(/[^\w.\- ]+/g, "_").trim();
  return base.slice(-120) || "clip.mp4";
}

/** Where a new clip for this creator should be written. The caller streams the upload there. */
export function newAssetLocation(creatorId: string, filename: string): { assetId: string; storageKey: string } {
  const assetId = newId("as");
  const extension = path.extname(filename).toLowerCase() || ".mp4";
  return { assetId, storageKey: `${creatorId}/assets/${assetId}/source${extension}` };
}

/** Records an uploaded clip and queues the project's footage for processing. */
export async function registerAsset(input: {
  assetId: string;
  creatorId: string;
  projectId: string;
  storageKey: string;
  filename: string;
  sizeBytes: number;
  source?: Asset["source"];
  kind?: Asset["kind"];
  description?: string | null;
}): Promise<void> {
  await db.insert(assets).values({
    id: input.assetId,
    creatorId: input.creatorId,
    projectId: input.projectId,
    storageKey: input.storageKey,
    filename: input.filename,
    sizeBytes: input.sizeBytes,
    source: input.source ?? "upload",
    kind: input.kind ?? "unknown",
    description: input.description ?? null,
  });
  // A short delay lets a batch of uploads land before one ingest handles them together.
  await enqueue(
    "project.ingest",
    { projectId: input.projectId },
    {
      creatorId: input.creatorId,
      projectId: input.projectId,
      dedupeKey: `ingest:${input.projectId}`,
      runAt: new Date(Date.now() + 1200),
      maxAttempts: 2,
    },
  );
}

export async function projectAssets(projectId: string): Promise<Asset[]> {
  return db.select().from(assets).where(eq(assets.projectId, projectId)).orderBy(asc(assets.createdAt));
}

export async function libraryAssets(creatorId: string): Promise<Asset[]> {
  return db
    .select()
    .from(assets)
    .where(and(eq(assets.creatorId, creatorId), eq(assets.inLibrary, true), eq(assets.status, "ready")))
    .orderBy(desc(assets.createdAt));
}

function descriptionFromFilename(filename: string): string {
  return path
    .basename(filename, path.extname(filename))
    .replace(/[-_.]+/g, " ")
    .replace(/\b(img|vid|mov|dsc|clip)\b\s*\d*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Processes freshly uploaded clips: reads their dimensions, makes thumbnails,
 * transcribes the ones with speech, decides A-roll or B-roll, and matches each
 * clip to the shot list. Anything it can't place is left in the unmatched tray.
 */
export async function ingestProject(projectId: string): Promise<void> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return;
  const pending = (await projectAssets(projectId)).filter(
    (asset) => asset.status === "uploaded" || asset.status === "processing",
  );
  if (pending.length === 0) return;
  const workDir = await makeWorkDir(`ingest-${projectId}`);
  const list = await projectShots(projectId);
  const script = project.script;

  try {
    const usable: Array<Asset & { file: string }> = [];
    for (const asset of pending) {
      const file = pathFor(asset.storageKey);
      try {
        const info = await probe(file);
        if (!info.hasVideo || info.duration < 0.3) throw new Error("This file has no video in it.");
        const thumbFile = path.join(workDir, `${asset.id}.jpg`);
        await thumbnail(file, Math.min(1, info.duration / 2), thumbFile);
        const thumbKey = `${asset.creatorId}/assets/${asset.id}/thumb.jpg`;
        await copyIn(thumbKey, thumbFile);
        const [updated] = await db
          .update(assets)
          .set({
            status: "processing",
            duration: Number(info.duration.toFixed(2)),
            width: info.width,
            height: info.height,
            hasAudio: info.hasAudio,
            thumbKey,
          })
          .where(eq(assets.id, asset.id))
          .returning();
        usable.push({ ...updated, file });
      } catch (error) {
        await db
          .update(assets)
          .set({ status: "failed", error: error instanceof Error ? error.message.slice(0, 300) : "Could not read this file." })
          .where(eq(assets.id, asset.id));
      }
    }

    // Speech decides the kind: a clip someone talks in is A-roll, the rest is B-roll.
    const withAudio = usable.filter((asset) => asset.hasAudio && asset.kind !== "b_roll");
    const transcripts = await transcribe(withAudio.map((asset) => asset.file), workDir);
    const silent: Array<Asset & { file: string }> = [];
    for (const asset of usable) {
      const transcript = transcripts.get(asset.file) ?? null;
      const spoken = (transcript?.words.length ?? 0) >= 3;
      const heard = transcripts.has(asset.file) && transcript !== null;
      const kind: Asset["kind"] = spoken ? "a_roll" : asset.kind === "b_roll" || heard || !asset.hasAudio ? "b_roll" : "unknown";
      await db
        .update(assets)
        .set({ kind, transcript: spoken ? transcript : null, inLibrary: kind === "b_roll" })
        .where(eq(assets.id, asset.id));
      asset.kind = kind;
      asset.transcript = spoken ? transcript : null;
      if (kind === "b_roll") silent.push(asset);
    }

    // A-roll goes on the line of the script it says.
    if (script) {
      for (const asset of usable) {
        if (asset.kind !== "a_roll" || !asset.transcript) continue;
        let best: { shot: Shot; score: number } | null = null;
        for (const shot of list.filter((entry) => entry.type === "a_roll")) {
          const found = alignText(lineForShot(script, shot.beat), asset.transcript.words);
          if (found && found.score >= 0.5) {
            if (!best || found.score > best.score) best = { shot, score: found.score };
            await db.update(shots).set({ done: true }).where(eq(shots.id, shot.id));
          }
        }
        if (best) await db.update(assets).set({ shotId: best.shot.id }).where(eq(assets.id, asset.id));
      }
    }

    // B-roll goes on the shot it was filmed for: by sight with Claude, by filename without.
    const brollShots = list.filter((shot) => shot.type === "b_roll");
    if (silent.length > 0) {
      const seen = await matchFootage({
        shots: brollShots.map((shot) => ({ id: shot.id, description: shot.description })),
        clips: await Promise.all(
          silent.map(async (asset) => ({
            filename: asset.filename,
            jpegBase64: (await fs.readFile(path.join(workDir, `${asset.id}.jpg`))).toString("base64"),
          })),
        ),
      });
      const taken = new Set<string>();
      for (const [index, asset] of silent.entries()) {
        const description =
          asset.description ?? seen?.[index]?.description ?? SAMPLE_BROLL_LABELS[asset.filename] ?? descriptionFromFilename(asset.filename);
        let shotId = seen?.[index]?.shotId ?? null;
        if (!shotId) {
          const ranked = brollShots
            .map((shot) => ({ shot, score: textOverlap(`${asset.filename} ${description}`, shot.description) }))
            .sort((a, b) => b.score - a.score);
          if (ranked[0] && ranked[0].score >= 0.5) shotId = ranked[0].shot.id;
          // Sample footage isn't filmed for any shot in particular, so spread it over the list.
          if (!shotId && asset.source === "sample") {
            shotId = brollShots.find((shot) => !taken.has(shot.id))?.id ?? null;
          }
        }
        if (shotId) {
          taken.add(shotId);
          await db.update(shots).set({ done: true }).where(eq(shots.id, shotId));
        }
        await db.update(assets).set({ description: description || null, shotId }).where(eq(assets.id, asset.id));
      }
    }

    await db
      .update(assets)
      .set({ status: "ready" })
      .where(inArray(assets.id, usable.map((asset) => asset.id)));
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

/** Moves a clip onto a shot, or back to the unmatched tray when `shotId` is null. */
export async function assignAsset(creatorId: string, assetId: string, shotId: string | null): Promise<void> {
  const [asset] = await db.select().from(assets).where(and(eq(assets.id, assetId), eq(assets.creatorId, creatorId)));
  if (!asset?.projectId) return;
  if (!shotId) {
    await db.update(assets).set({ shotId: null }).where(eq(assets.id, assetId));
    return;
  }
  const [shot] = await db.select().from(shots).where(and(eq(shots.id, shotId), eq(shots.projectId, asset.projectId)));
  if (!shot) return;
  const project = await getProject(creatorId, asset.projectId);
  const kind = shot.type;
  // A clip nobody could transcribe still needs word timings for captions. Estimate them from the script.
  const transcript =
    kind === "a_roll" && !asset.transcript && asset.duration
      ? estimateTranscript(lineForShot(project?.script ?? null, shot.beat), asset.duration)
      : asset.transcript;
  await db
    .update(assets)
    .set({ shotId, kind, transcript: kind === "a_roll" ? transcript : null, inLibrary: kind === "b_roll" })
    .where(eq(assets.id, assetId));
  await db.update(shots).set({ done: true }).where(eq(shots.id, shotId));
}

export async function deleteAsset(creatorId: string, assetId: string): Promise<void> {
  const [asset] = await db.select().from(assets).where(and(eq(assets.id, assetId), eq(assets.creatorId, creatorId)));
  if (!asset) return;
  await db.delete(assets).where(eq(assets.id, assetId));
  await removePrefix(`${creatorId}/assets/${assetId}`);
}

/** Generates stand-in clips for the project's script, so the pipeline can be tried without filming. */
export async function addSampleFootage(creatorId: string, projectId: string): Promise<number> {
  const project = await getProject(creatorId, projectId);
  const script: Script | null = project?.script ?? null;
  if (!project || !script) return 0;
  const workDir = await makeWorkDir(`sample-${projectId}`);
  try {
    const clips = await generateSampleFootage(script, workDir);
    for (const clip of clips) {
      const location = newAssetLocation(creatorId, clip.filename);
      const size = (await fs.stat(clip.file)).size;
      await moveIn(location.storageKey, clip.file);
      await registerAsset({
        ...location,
        creatorId,
        projectId,
        filename: clip.filename,
        sizeBytes: size,
        source: "sample",
        kind: clip.kind === "b_roll" ? "b_roll" : "unknown",
        description: clip.kind === "b_roll" ? (SAMPLE_BROLL_LABELS[clip.filename] ?? null) : null,
      });
    }
    return clips.length;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
