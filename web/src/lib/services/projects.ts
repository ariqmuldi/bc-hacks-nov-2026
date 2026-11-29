import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { rewriteBeat, writeScript, type BrollSuggestion } from "@/lib/ai/writing";
import { db } from "@/lib/db";
import { assets, ideas, projects, reels, shots, type Project, type Shot } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { enqueue } from "@/lib/jobs/queue";
import { removePrefix } from "@/lib/storage";
import { clamp } from "@/lib/utils";
import type { ReelFormat, Script, VariantAxes } from "@/types/domain";
import { profileContext } from "./profile";

export async function getProject(creatorId: string, projectId: string): Promise<Project | null> {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.creatorId, creatorId)));
  return project ?? null;
}

export async function listProjects(creatorId: string): Promise<Project[]> {
  return db.select().from(projects).where(eq(projects.creatorId, creatorId)).orderBy(desc(projects.createdAt));
}

export async function projectShots(projectId: string): Promise<Shot[]> {
  return db.select().from(shots).where(eq(shots.projectId, projectId)).orderBy(asc(shots.ordinal));
}

type NewProject = {
  creatorId: string;
  ideaId: string | null;
  title: string;
  angle: string;
  topic: string;
  format: ReelFormat;
  variantCount: number;
};

/** Creates a project and starts writing its script and shot list in the background. */
export async function createProject(input: NewProject): Promise<Project> {
  const id = newId("prj");
  const [project] = await db
    .insert(projects)
    .values({
      id,
      creatorId: input.creatorId,
      ideaId: input.ideaId,
      title: input.title,
      angle: input.angle,
      topic: input.topic,
      format: input.format,
      variantCount: clamp(input.variantCount, 3, 15),
    })
    .returning();
  if (input.ideaId) await db.update(ideas).set({ status: "started" }).where(eq(ideas.id, input.ideaId));
  await enqueue("project.script", { projectId: id }, { creatorId: input.creatorId, projectId: id, dedupeKey: `script:${id}` });
  return project;
}

const FRAMINGS = ["Close", "Medium"] as const;

/**
 * Makes the shot list agree with the script: one A-roll shot per hook, beat and
 * closing line, plus the B-roll suggested for each beat. Shots for lines that
 * still exist are kept, so ticks and matched clips survive an edit.
 */
export async function syncShots(
  projectId: string,
  script: Script,
  broll: Record<string, BrollSuggestion[]> = {},
): Promise<void> {
  const existing = await projectShots(projectId);
  const keys = [
    ...script.hooks.map((hook) => `hook:${hook.id}`),
    ...script.beats.map((beat) => `beat:${beat.id}`),
    ...(script.cta.trim() ? ["cta"] : []),
  ];
  const stale = existing.filter((shot) => !keys.includes(shot.beat));
  if (stale.length) {
    const ids = stale.map((shot) => shot.id);
    await db.update(assets).set({ shotId: null }).where(inArray(assets.shotId, ids));
    await db.delete(shots).where(inArray(shots.id, ids));
  }

  let ordinal = 0;
  let speaking = 0;
  for (const key of keys) {
    const mine = existing.filter((shot) => shot.beat === key);
    const aRoll = mine.find((shot) => shot.type === "a_roll");
    if (aRoll) {
      await db.update(shots).set({ ordinal }).where(eq(shots.id, aRoll.id));
    } else {
      await db.insert(shots).values({
        id: newId("shot"),
        projectId,
        type: "a_roll",
        beat: key,
        ordinal,
        description: "",
        framing: key.startsWith("beat:") ? FRAMINGS[(speaking + 1) % 2] : "Close",
        eyeline: "Into the lens",
      });
    }
    ordinal += 1;
    speaking += 1;

    const keptBroll = mine.filter((shot) => shot.type === "b_roll");
    for (const shot of keptBroll) {
      await db.update(shots).set({ ordinal }).where(eq(shots.id, shot.id));
      ordinal += 1;
    }
    if (keptBroll.length === 0 && key.startsWith("beat:")) {
      for (const suggestion of broll[key.slice(5)] ?? []) {
        await db.insert(shots).values({
          id: newId("shot"),
          projectId,
          type: "b_roll",
          beat: key,
          ordinal,
          description: suggestion.description,
          targetSeconds: suggestion.seconds,
        });
        ordinal += 1;
      }
    }
  }
}

/** Writes the script in the creator's voice, then builds the shot list from it. */
export async function writeProjectScript(projectId: string): Promise<void> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project || project.script) return;
  const [idea] = project.ideaId ? await db.select().from(ideas).where(eq(ideas.id, project.ideaId)) : [];
  const samples = await db
    .select({ transcript: reels.transcript })
    .from(reels)
    .where(and(eq(reels.creatorId, project.creatorId), eq(reels.isTrial, false)))
    .orderBy(desc(reels.views))
    .limit(6);

  const draft = await writeScript({
    profile: await profileContext(project.creatorId),
    brief: {
      title: project.title,
      angle: project.angle,
      why: idea?.why ?? "",
      topic: project.topic,
      format: project.format,
      hooks: idea?.hooks ?? [],
    },
    voiceSamples: samples.map((reel) => reel.transcript).filter((text): text is string => Boolean(text)).slice(0, 3),
  });
  await db
    .update(projects)
    .set({ script: draft.value.script, status: "filming", generatedBy: draft.by, updatedAt: new Date() })
    .where(eq(projects.id, projectId));
  await syncShots(projectId, draft.value.script, draft.value.broll);
}

function cleanScript(script: Script): Script {
  const text = (value: string, max: number) => value.replace(/\s+/g, " ").trim().slice(0, max);
  return {
    hooks: script.hooks
      .map((hook) => ({ ...hook, text: text(hook.text, 240) }))
      .filter((hook) => hook.text)
      .slice(0, 5),
    beats: script.beats
      .map((beat) => ({ ...beat, text: text(beat.text, 600) }))
      .filter((beat) => beat.text)
      .slice(0, 8),
    cta: text(script.cta, 240),
    headlines: script.headlines.map((line) => text(line, 80)).filter(Boolean).slice(0, 3),
    captionShort: script.captionShort.trim().slice(0, 400),
    captionLong: script.captionLong.trim().slice(0, 2200),
  };
}

/** Saves an inline edit to the script. */
export async function saveScript(creatorId: string, projectId: string, script: Script): Promise<Project | null> {
  const project = await getProject(creatorId, projectId);
  if (!project) return null;
  const cleaned = cleanScript(script);
  if (cleaned.hooks.length === 0 || cleaned.beats.length === 0) return project;
  const [updated] = await db
    .update(projects)
    .set({ script: cleaned, updatedAt: new Date() })
    .where(eq(projects.id, projectId))
    .returning();
  await syncShots(projectId, cleaned);
  return updated;
}

/** Rewrites one hook, beat or the closing line: "shorter", "punchier", "more personal". */
export async function rewritePart(
  creatorId: string,
  projectId: string,
  target: string,
  instruction: string,
): Promise<boolean> {
  const project = await getProject(creatorId, projectId);
  const script = project?.script;
  if (!project || !script) return false;
  const current =
    target === "cta"
      ? script.cta
      : target.startsWith("hook:")
        ? script.hooks.find((hook) => hook.id === target.slice(5))?.text
        : script.beats.find((beat) => beat.id === target.slice(5))?.text;
  if (!current) return false;

  const rewritten = await rewriteBeat({
    profile: await profileContext(creatorId),
    script,
    target: current,
    instruction,
  });
  const next: Script = {
    ...script,
    cta: target === "cta" ? rewritten.value : script.cta,
    hooks: script.hooks.map((hook) => (`hook:${hook.id}` === target ? { ...hook, text: rewritten.value } : hook)),
    beats: script.beats.map((beat) => (`beat:${beat.id}` === target ? { ...beat, text: rewritten.value } : beat)),
  };
  await saveScript(creatorId, projectId, next);
  return true;
}

export async function setShotDone(creatorId: string, shotId: string, done: boolean): Promise<void> {
  const [row] = await db
    .select({ id: shots.id })
    .from(shots)
    .innerJoin(projects, eq(projects.id, shots.projectId))
    .where(and(eq(shots.id, shotId), eq(projects.creatorId, creatorId)));
  if (row) await db.update(shots).set({ done }).where(eq(shots.id, shotId));
}

/** Deletes a project that has not been posted, with its variants and renders. Uploaded clips stay in the library. */
export async function deleteProject(creatorId: string, projectId: string): Promise<boolean> {
  const project = await getProject(creatorId, projectId);
  if (!project || ["testing", "decided", "pushed"].includes(project.status)) return false;
  await db.update(assets).set({ projectId: null, shotId: null }).where(eq(assets.projectId, projectId));
  await db.delete(projects).where(eq(projects.id, projectId));
  await removePrefix(`${creatorId}/variants/${projectId}`);
  return true;
}

export async function updateTestSetup(
  creatorId: string,
  projectId: string,
  setup: { variantCount: number; lockedAxes: Partial<VariantAxes> },
): Promise<void> {
  await db
    .update(projects)
    .set({ variantCount: clamp(Math.round(setup.variantCount), 3, 15), lockedAxes: setup.lockedAxes, updatedAt: new Date() })
    .where(and(eq(projects.id, projectId), eq(projects.creatorId, creatorId)));
}
