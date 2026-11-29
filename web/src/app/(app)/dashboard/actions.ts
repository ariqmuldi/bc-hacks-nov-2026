"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { DISMISS_REASONS, dismissIdea, getIdea, saveIdea } from "@/lib/services/ideas";
import { createProject } from "@/lib/services/projects";

/** "Start project": creates the project and sends the creator to its script. */
export async function startProject(ideaId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  const idea = await getIdea(creator.id, ideaId);
  if (!idea) redirect("/dashboard");
  const project = await createProject({
    creatorId: creator.id,
    ideaId: idea.id,
    title: idea.title,
    angle: idea.angle,
    topic: idea.topic,
    format: idea.format,
    variantCount: creator.settings.defaultVariantCount,
  });
  redirect(`/projects/${project.id}`);
}

export async function toggleSaved(ideaId: string, saved: boolean): Promise<void> {
  const creator = await requireOnboardedCreator();
  await saveIdea(creator.id, ideaId, saved);
  refresh();
}

/** "Not for me", with a one-tap reason that trains the profile. */
export async function notForMe(ideaId: string, reason: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  const known = DISMISS_REASONS.find((entry) => entry === reason) ?? "Not interested";
  await dismissIdea(creator.id, ideaId, known);
  refresh();
}
