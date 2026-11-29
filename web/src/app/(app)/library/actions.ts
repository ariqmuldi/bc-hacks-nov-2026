"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { deleteAsset } from "@/lib/services/assets";

const idSchema = z.string().regex(/^as_[0-9a-z]{6,24}$/);

/** Deletes a clip from the library, along with its file. Only the owner's clips can be removed. */
export async function deleteClip(clipId: string): Promise<void> {
  const creator = await requireOnboardedCreator();
  if (idSchema.safeParse(clipId).success) await deleteAsset(creator.id, clipId);
  refresh();
}
