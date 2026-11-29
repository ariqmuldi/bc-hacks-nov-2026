import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, gte } from "drizzle-orm";
import { quotableLines, writeFaceless } from "@/lib/ai/writing";
import { db } from "@/lib/db";
import { assets, creators, ideas, projects, reels, variants, type Asset, type Creator, type Project } from "@/lib/db/schema";
import { textOverlap } from "@/lib/engine/align";
import { CANVAS } from "@/lib/engine/planner";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { instagramFor } from "@/lib/instagram";
import { enqueue } from "@/lib/jobs/queue";
import { FatalJobError } from "@/lib/jobs/worker";
import { ffmpeg, probe, thumbnail } from "@/lib/media/ffmpeg";
import { copyIn, makeWorkDir, moveIn } from "@/lib/storage";
import { dayKey } from "@/lib/utils";
import type { CutPlan, FacelessFormat, ReelFormat, TextOverlay, VariantAxes, VideoSegment } from "@/types/domain";
import { libraryAssets, newAssetLocation } from "./assets";
import { profileContext } from "./profile";
import { startTest } from "./tests";

const FORMATS: FacelessFormat[] = ["text_over_broll", "pov", "quote"];
const AS_REEL_FORMAT: Record<FacelessFormat, ReelFormat> = {
  text_over_broll: "broll_text",
  pov: "pov",
  quote: "quote",
};
const FRAME = 1 / CANVAS.fps;
const snap = (seconds: number) => Math.round(seconds / FRAME) * FRAME;

/** Saves a finished clip into the creator's B-roll library. */
async function addLibraryClip(
  creatorId: string,
  file: string,
  filename: string,
  description: string,
  workDir: string,
): Promise<Asset> {
  const info = await probe(file);
  const location = newAssetLocation(creatorId, filename);
  const thumbFile = path.join(workDir, `${location.assetId}.jpg`);
  await thumbnail(file, Math.min(1, info.duration / 2), thumbFile);
  const thumbKey = `${creatorId}/assets/${location.assetId}/thumb.jpg`;
  await copyIn(thumbKey, thumbFile);
  const size = (await fs.stat(file)).size;
  await moveIn(location.storageKey, file);
  const [asset] = await db
    .insert(assets)
    .values({
      id: location.assetId,
      creatorId,
      projectId: null,
      kind: "b_roll",
      storageKey: location.storageKey,
      thumbKey,
      filename,
      sizeBytes: size,
      duration: Number(info.duration.toFixed(2)),
      width: info.width,
      height: info.height,
      hasAudio: false,
      description,
      status: "ready",
      inLibrary: true,
      source: "stock",
    })
    .returning();
  return asset;
}

type PexelsVideo = { video_files?: Array<{ link: string; width: number; height: number; file_type?: string }> };

/** The licensed stock fallback: a portrait clip from Pexels, when a key is configured. */
async function fetchStockClip(creatorId: string, query: string, workDir: string): Promise<Asset | null> {
  const key = env.pexelsKey;
  if (!key) return null;
  try {
    const url = new URL("https://api.pexels.com/videos/search");
    url.searchParams.set("query", query);
    url.searchParams.set("orientation", "portrait");
    url.searchParams.set("per_page", "5");
    const response = await fetch(url, { headers: { authorization: key } });
    if (!response.ok) return null;
    const data = (await response.json()) as { videos?: PexelsVideo[] };
    const file = (data.videos ?? [])
      .flatMap((video) => video.video_files ?? [])
      .filter((entry) => entry.height > entry.width && entry.height >= 1280 && entry.height <= 2200)
      .sort((a, b) => a.height - b.height)[0];
    if (!file) return null;
    const download = await fetch(file.link);
    if (!download.ok) return null;
    const target = path.join(workDir, "stock.mp4");
    await fs.writeFile(target, Buffer.from(await download.arrayBuffer()));
    return await addLibraryClip(creatorId, target, `stock-${query.replace(/\W+/g, "-")}.mp4`, `Stock: ${query}`, workDir);
  } catch (error) {
    console.warn("[faceless] stock footage lookup failed", error);
    return null;
  }
}

const BACKDROPS = [
  { name: "dusk", colors: "c0=0x1f2a44:c1=0x0a0f1e:c2=0x41557b" },
  { name: "moss", colors: "c0=0x2c4a3e:c1=0x101d18:c2=0x587d6c" },
  { name: "clay", colors: "c0=0x5a3d32:c1=0x1f1410:c2=0x8a6252" },
];

/** A plain moving backdrop, for a library with no footage in it yet. */
async function makeBackdrop(creatorId: string, index: number, workDir: string): Promise<Asset> {
  const backdrop = BACKDROPS[index % BACKDROPS.length];
  const file = path.join(workDir, `backdrop-${backdrop.name}.mp4`);
  await ffmpeg([
    "-f", "lavfi", "-i", `gradients=s=1080x1920:${backdrop.colors}:n=3:speed=0.015:r=30`,
    "-t", "9",
    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", "30", "-an",
    file,
  ]);
  return addLibraryClip(creatorId, file, `backdrop-${backdrop.name}.mp4`, `Soft ${backdrop.name} backdrop`, workDir);
}

async function chooseClip(creatorId: string, query: string, used: number, workDir: string): Promise<Asset> {
  const library = (await libraryAssets(creatorId)).filter((asset) => (asset.duration ?? 0) >= 2);
  const scored = library
    .map((asset) => ({ asset, score: textOverlap(`${asset.description ?? ""} ${asset.filename}`, query) }))
    .sort((a, b) => b.score - a.score);
  if (scored[0] && scored[0].score >= 0.34) return scored[0].asset;
  const stock = await fetchStockClip(creatorId, query, workDir);
  if (stock) return stock;
  // Nothing matches by description: rotate through what the creator has filmed.
  const own = library.filter((asset) => asset.source !== "stock");
  if (own.length) return own[used % own.length];
  if (library.length) return library[used % library.length];
  return makeBackdrop(creatorId, used, workDir);
}

function facelessPlan(input: {
  clip: Asset;
  lines: string[];
  caption: { short: string; long: string };
  track: { audioId: string; title: string } | null;
}): CutPlan {
  const { clip, lines } = input;
  const perLine = 2.4;
  const duration = snap(lines.length === 1 ? 6 : 1.4 + perLine * (lines.length - 1) + 1.2);
  const clipLength = Math.max(1, (clip.duration ?? 4) - 0.2);

  // Loop the clip if it is shorter than the reel.
  const video: VideoSegment[] = [];
  let remaining = duration;
  while (remaining > FRAME / 2) {
    const length = snap(Math.min(remaining, clipLength));
    video.push({ kind: "clip", assetId: clip.id, in: 0.05, out: Number((0.05 + length).toFixed(3)), role: "b_roll", zoom: 1 });
    remaining -= length;
  }

  const overlays: TextOverlay[] = [];
  if (lines.length === 1) {
    overlays.push({ kind: "opener", text: lines[0], start: 0.2, end: Number((duration - 0.2).toFixed(3)) });
  } else {
    // The first line stays up as the title. The rest appear one at a time underneath.
    overlays.push({ kind: "headline", text: lines[0], start: 0.2, end: Number((duration - 0.2).toFixed(3)) });
    lines.slice(1).forEach((line, index) => {
      const start = 1.2 + index * perLine;
      overlays.push({
        kind: "opener",
        text: line,
        start: Number(start.toFixed(3)),
        end: Number(Math.min(duration - 0.2, start + perLine - 0.15).toFixed(3)),
      });
    });
  }

  return {
    version: 1,
    canvas: { ...CANVAS },
    video,
    audio: [{ kind: "silence", duration }],
    captions: { style: "none", cues: [] },
    overlays,
    music: input.track
      ? { source: "instagram_audio", audioId: input.track.audioId, title: input.track.title, audioVolume: 100, videoVolume: 1 }
      : { source: "none" },
    post: { caption: input.caption.short, coverAtSec: Number(Math.min(duration - 0.5, 1.5).toFixed(3)) },
    duration,
    notes: "Faceless: a background clip, on-screen text and a trending track. Nobody speaks.",
  };
}

/** Makes one faceless reel with a few wordings to test, and queues its renders. */
export async function generateFaceless(creatorId: string, requested?: FacelessFormat): Promise<string> {
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!creator) throw new FatalJobError("That account no longer exists.");
  const past = await db
    .select({ title: projects.title })
    .from(projects)
    .where(and(eq(projects.creatorId, creatorId), eq(projects.kind, "faceless")))
    .orderBy(desc(projects.createdAt));
  const format = requested ?? FORMATS[past.length % FORMATS.length];

  const todays = await db
    .select({ title: ideas.title })
    .from(ideas)
    .where(and(eq(ideas.creatorId, creatorId), eq(ideas.batchDate, dayKey(new Date()))));
  const own = await db
    .select({ transcript: reels.transcript })
    .from(reels)
    .where(and(eq(reels.creatorId, creatorId), eq(reels.isTrial, false)))
    .orderBy(desc(reels.views))
    .limit(30);

  const draft = await writeFaceless({
    profile: await profileContext(creatorId),
    format,
    ideaTitles: todays.map((idea) => idea.title),
    ownLines: quotableLines(own.map((reel) => reel.transcript).filter((text): text is string => Boolean(text))),
    avoidTitles: past.slice(0, 10).map((project) => project.title),
    seed: past.length,
  });
  const wordings = draft.value.wordings.slice(0, 3);
  if (wordings.length === 0) throw new FatalJobError("No text was written for this reel.");

  const workDir = await makeWorkDir(`faceless-${creatorId}`);
  try {
    const clip = await chooseClip(creatorId, `${draft.value.brollQuery} ${draft.value.topic}`, past.length, workDir);
    let track: { audioId: string; title: string } | null = null;
    try {
      const tracks = await instagramFor(creator).trendingAudio();
      const chosen = tracks[past.length % Math.max(1, tracks.length)];
      track = chosen ? { audioId: chosen.audioId, title: chosen.title } : null;
    } catch {
      track = null;
    }

    const projectId = newId("prj");
    await db.insert(projects).values({
      id: projectId,
      creatorId,
      kind: "faceless",
      title: draft.value.title,
      topic: draft.value.topic,
      format: AS_REEL_FORMAT[format],
      status: "editing",
      facelessSpec: { format, lines: wordings, seconds: 6 },
      variantCount: wordings.length,
      generatedBy: draft.by,
    });

    const rows = wordings.map((lines, index) => {
      const axes: VariantAxes = {
        hook: "text_only",
        style: "clean",
        captions: "none",
        length: "full",
        overlay: `headline:${index}`,
        audio: track ? "trending" : "original",
        copy: "short_a",
      };
      const cutPlan = facelessPlan({
        clip,
        lines,
        caption: { short: draft.value.captionShort, long: draft.value.captionLong },
        track,
      });
      return {
        id: newId("var"),
        projectId,
        ordinal: index + 1,
        label: `Wording ${index + 1}`,
        cutPlan,
        axes,
        changedAxis: index === 0 ? null : "overlay",
        duration: cutPlan.duration,
        plannedBy: draft.by,
      };
    });
    await db.insert(variants).values(rows);
    for (const row of rows) {
      await enqueue(
        "variant.render",
        { variantId: row.id },
        { creatorId, projectId, dedupeKey: `render:${row.id}`, maxAttempts: 2 },
      );
    }
    return projectId;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

/** With approval turned off, a finished faceless reel goes straight to testing. */
export async function autoApproveFaceless(projectId: string): Promise<void> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project || project.kind !== "faceless") return;
  const [creator] = await db.select().from(creators).where(eq(creators.id, project.creatorId));
  if (!creator || creator.settings.faceless.requireApproval) return;
  await startTest(creator.id, projectId);
}

export async function facelessProjects(creatorId: string): Promise<Project[]> {
  return db
    .select()
    .from(projects)
    .where(and(eq(projects.creatorId, creatorId), eq(projects.kind, "faceless")))
    .orderBy(desc(projects.createdAt))
    .limit(30);
}

export async function facelessMadeToday(creatorId: string): Promise<number> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.creatorId, creatorId), eq(projects.kind, "faceless"), gte(projects.createdAt, start)));
  return rows.length;
}

/** Autopilot: tops the day up to the creator's cap. Called by the scheduler. */
export async function runAutopilot(creator: Creator): Promise<void> {
  const settings = creator.settings.faceless;
  if (!settings.enabled) return;
  const made = await facelessMadeToday(creator.id);
  const date = dayKey(new Date());
  for (let slot = made; slot < settings.dailyCap; slot += 1) {
    await enqueue(
      "faceless.generate",
      { creatorId: creator.id },
      { creatorId: creator.id, dedupeKey: `faceless:${creator.id}:${date}:${slot}`, dedupe: "ever", maxAttempts: 2 },
    );
  }
}
