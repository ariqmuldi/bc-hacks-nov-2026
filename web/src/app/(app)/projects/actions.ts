"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { enqueue } from "@/lib/jobs/queue";
import { addSampleFootage, assignAsset, deleteAsset } from "@/lib/services/assets";
import {
  createProject,
  deleteProject,
  getProject,
  rewritePart,
  saveScript,
  setShotDone,
  updateTestSetup,
} from "@/lib/services/projects";
import { fastForward, markPushed, setTestMetric, startTest } from "@/lib/services/tests";
import { requestVariants, setVariantRemoved } from "@/lib/services/variants";
import { AXIS_KEYS, HOOK_TYPES, REEL_FORMATS, type Script, type VariantAxes } from "@/types/domain";

export type FormState = { error?: string };

const newProjectSchema = z.object({
  title: z.string().trim().min(3, "Give the idea a title.").max(120),
  angle: z.string().trim().max(400),
  format: z.enum(REEL_FORMATS),
});

/** Starts a project from the creator's own idea instead of one from the dashboard. */
export async function createOwnProject(_previous: FormState, formData: FormData): Promise<FormState> {
  const creator = await requireOnboardedCreator();
  const parsed = newProjectSchema.safeParse({
    title: formData.get("title"),
    angle: formData.get("angle") ?? "",
    format: formData.get("format"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const project = await createProject({
    creatorId: creator.id,
    ideaId: null,
    title: parsed.data.title,
    angle: parsed.data.angle,
    topic: "",
    format: parsed.data.format,
    variantCount: creator.settings.defaultVariantCount,
  });
  redirect(`/projects/${project.id}`);
}

export async function removeProject(projectId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  await deleteProject(creator.id, projectId);
  redirect("/projects");
}

/** Asks for the script again after a failed attempt. */
export async function retryScript(projectId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  const project = await getProject(creator.id, projectId);
  if (project && !project.script) {
    await enqueue("project.script", { projectId }, { creatorId: creator.id, projectId, dedupeKey: `script:${projectId}` });
  }
  refresh();
}

const scriptSchema = z.object({
  hooks: z.array(z.object({ id: z.string().min(1).max(40), text: z.string().max(400), type: z.enum(HOOK_TYPES) })).max(8),
  beats: z.array(z.object({ id: z.string().min(1).max(40), text: z.string().max(1200) })).max(12),
  cta: z.string().max(400),
  headlines: z.array(z.string().max(120)).max(5),
  captionShort: z.string().max(600),
  captionLong: z.string().max(2400),
});

function parseScript(json: string): Script | null {
  try {
    const parsed = scriptSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function saveScriptDraft(projectId: string, json: string): Promise<FormState> {
  const creator = await requireOnboardedCreator();
  const script = parseScript(json);
  if (!script) return { error: "That script couldn't be saved. Reload and try again." };
  if (!script.hooks.some((hook) => hook.text.trim()) || !script.beats.some((beat) => beat.text.trim())) {
    return { error: "Keep at least one hook and one beat." };
  }
  await saveScript(creator.id, projectId, script);
  refresh();
  return {};
}

const INSTRUCTIONS = ["shorter", "punchier", "more personal"] as const;

/** Saves whatever is in the editor, then rewrites one block. */
export async function rewriteBlock(projectId: string, target: string, instruction: string, json: string): Promise<FormState> {
  const creator = await requireOnboardedCreator();
  const script = parseScript(json);
  if (script) await saveScript(creator.id, projectId, script);
  const wanted = INSTRUCTIONS.find((entry) => entry === instruction) ?? instruction.trim().slice(0, 120);
  if (!wanted || !/^(cta|hook:[\w-]+|beat:[\w-]+)$/.test(target)) return { error: "Nothing to rewrite." };
  const done = await rewritePart(creator.id, projectId, target, wanted);
  refresh();
  return done ? {} : { error: "That block no longer exists." };
}

export async function toggleShot(shotId: string, done: boolean): Promise<void> {
  const creator = await requireOnboardedCreator();
  await setShotDone(creator.id, shotId, done);
  refresh();
}

/** Drag a clip onto a shot, or back to the tray with a null shot. */
export async function placeClip(assetId: string, shotId: string | null): Promise<void> {
  const creator = await requireOnboardedCreator();
  await assignAsset(creator.id, assetId, shotId);
  refresh();
}

export async function removeClip(assetId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  await deleteAsset(creator.id, assetId);
  refresh();
}

export async function useSampleFootage(projectId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  await addSampleFootage(creator.id, projectId);
  refresh();
}

/** Saves the variant count and axis locks, then plans and renders the batch. */
export async function generateVariants(projectId: string, formData: FormData): Promise<void> {
  const creator = await requireOnboardedCreator();
  const project = await getProject(creator.id, projectId);
  if (!project) redirect("/projects");
  const locked: Partial<VariantAxes> = {};
  for (const axis of AXIS_KEYS) {
    const value = formData.get(`lock:${axis}`);
    if (typeof value === "string" && value && value !== "vary") locked[axis] = value.slice(0, 60);
  }
  const count = Number(formData.get("count") ?? project.variantCount);
  await updateTestSetup(creator.id, projectId, {
    variantCount: Number.isFinite(count) ? count : project.variantCount,
    lockedAxes: locked,
  });
  await requestVariants(creator.id, projectId);
  refresh();
}

export async function toggleVariant(variantId: string, removed: boolean): Promise<void> {
  const creator = await requireOnboardedCreator();
  await setVariantRemoved(creator.id, variantId, removed);
  refresh();
}

/** Approves the batch and posts it as trial reels. */
export async function approveBatch(projectId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  const test = await startTest(creator.id, projectId);
  if (test) redirect(`/projects/${projectId}/test`);
  refresh();
}

export async function switchMetric(testId: string, metric: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  if (metric === "score" || metric === "views" || metric === "shares" || metric === "saves") {
    await setTestMetric(creator.id, testId, metric);
  }
  refresh();
}

export async function skipAhead(testId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  await fastForward(creator.id, testId);
  refresh();
}

export async function confirmPushed(testId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  await markPushed(creator.id, testId);
  refresh();
}
