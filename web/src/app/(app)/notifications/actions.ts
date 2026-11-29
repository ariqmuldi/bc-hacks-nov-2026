"use server";

import { refresh } from "next/cache";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { markAllRead } from "@/lib/services/notifications";

/** Marks everything in the signed-in creator's inbox as read. */
export async function markInboxRead(): Promise<void> {
  const creator = await requireOnboardedCreator();
  await markAllRead(creator.id);
  refresh();
}
