"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { startRepeat } from "@/lib/services/analytics";

const repeatSchema = z.object({
  reelId: z.string().min(1).max(64),
  mode: z.enum(["sequel", "remake"]),
});

/** "Make a sequel" or "Remake with a new hook": starts a project from a reel that did well. */
export async function repeatReel(formData: FormData): Promise<void> {
  const creator = await requireOnboardedCreator();
  const parsed = repeatSchema.safeParse({ reelId: formData.get("reelId"), mode: formData.get("mode") });
  if (!parsed.success) {
    refresh();
    return;
  }
  const project = await startRepeat(creator.id, parsed.data.reelId, parsed.data.mode);
  if (!project) {
    // The reel is gone or belongs to someone else. Show the list as it is now.
    refresh();
    return;
  }
  redirect(`/projects/${project.id}`);
}
