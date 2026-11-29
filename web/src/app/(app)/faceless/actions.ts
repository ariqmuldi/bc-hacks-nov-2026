"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { activeCreatorJobs, enqueue } from "@/lib/jobs/queue";
import { runAutopilot } from "@/lib/services/faceless";
import { deleteProject, getProject } from "@/lib/services/projects";
import { updateSettings } from "@/lib/services/settings";
import { startTest } from "@/lib/services/tests";
import { setVariantRemoved } from "@/lib/services/variants";
import type { FacelessFormat } from "@/types/domain";

const formatSchema = z.enum(["text_over_broll", "pov", "quote"]);
const idSchema = z.string().regex(/^[a-z]{2,6}_[0-9a-z]{6,24}$/);
const autopilotSchema = z.object({
  enabled: z.boolean(),
  dailyCap: z.coerce.number().int().min(1).max(5),
  requireApproval: z.boolean(),
});

/** Saves the autopilot switches. Turning autopilot on starts today's reels straight away. */
export async function saveAutopilot(formData: FormData): Promise<void> {
  const creator = await requireOnboardedCreator();
  const parsed = autopilotSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    dailyCap: formData.get("dailyCap"),
    requireApproval: formData.get("requireApproval") === "on",
  });
  if (parsed.success) {
    const settings = await updateSettings(creator.id, { faceless: parsed.data });
    // The scheduler tops the day up once a minute. Don't make the creator wait for it.
    if (settings?.faceless.enabled) await runAutopilot({ ...creator, settings });
  }
  refresh();
}

/** "Make one now": queues one faceless reel in the chosen format. */
export async function makeFaceless(format: FacelessFormat): Promise<void> {
  const creator = await requireOnboardedCreator();
  const parsed = formatSchema.safeParse(format);
  if (parsed.success) {
    const running = await activeCreatorJobs(creator.id, ["faceless.generate"]);
    // A few at a time is plenty. More than that is a double click, not a plan.
    if (running.length < 3) {
      await enqueue(
        "faceless.generate",
        { creatorId: creator.id, format: parsed.data },
        { creatorId: creator.id, maxAttempts: 2 },
      );
    }
  }
  refresh();
}

async function ownFacelessProject(creatorId: string, projectId: string) {
  if (!idSchema.safeParse(projectId).success) return null;
  const project = await getProject(creatorId, projectId);
  return project?.kind === "faceless" ? project : null;
}

/** Approves a reviewed reel: its ready wordings are posted as trial reels and the test begins. */
export async function approveFaceless(projectId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  const project = await ownFacelessProject(creator.id, projectId);
  if (project?.status === "review") await startTest(creator.id, project.id);
  refresh();
}

/** Throws away a reel that has not been posted. */
export async function discardFaceless(projectId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  const project = await ownFacelessProject(creator.id, projectId);
  if (project?.status === "review") await deleteProject(creator.id, project.id);
  refresh();
}

/** Takes one wording out of the batch before approval, or puts it back. */
export async function setWordingRemoved(variantId: string, removed: boolean): Promise<void> {
  const creator = await requireOnboardedCreator();
  if (idSchema.safeParse(variantId).success) {
    await setVariantRemoved(creator.id, variantId, removed === true);
  }
  refresh();
}
