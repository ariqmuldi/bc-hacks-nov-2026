"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { enqueue } from "@/lib/jobs/queue";
import { addCompetitors, cleanHandle, listCompetitors, removeCompetitor } from "@/lib/services/competitors";

const MAX_ACCOUNTS = 10;

export type AddAccountState = {
  status: "idle" | "added" | "error";
  message?: string;
  /** What was typed, handed back so a rejected entry isn't lost. */
  value?: string;
};

const handleSchema = z.string().trim().min(1).max(200);
const idSchema = z.string().min(1).max(64);

function queueRefresh(creatorId: string): Promise<string | null> {
  return enqueue("competitors.refresh", { creatorId }, { creatorId, dedupeKey: `refresh:${creatorId}` });
}

/** Adds an account to the radar and pulls its recent posts. */
export async function addAccount(_previous: AddAccountState, formData: FormData): Promise<AddAccountState> {
  const creator = await requireOnboardedCreator();
  const typed = handleSchema.safeParse(formData.get("handle"));
  if (!typed.success) {
    return { status: "error", message: "Enter an Instagram username or a profile link." };
  }
  const handle = cleanHandle(typed.data);
  if (!handle) {
    return {
      status: "error",
      message: "That doesn't look like an Instagram username. Use letters, numbers, dots and underscores.",
      value: typed.data,
    };
  }
  if (creator.igUsername?.toLowerCase() === handle) {
    return { status: "error", message: "That's your own account. Add one you want to learn from.", value: typed.data };
  }
  const tracked = await listCompetitors(creator.id);
  if (tracked.some((account) => account.igUsername === handle)) {
    return { status: "error", message: `@${handle} is already on your radar.`, value: typed.data };
  }
  if (tracked.length >= MAX_ACCOUNTS) {
    return { status: "error", message: "You can track up to 10 accounts. Remove one to add another.", value: typed.data };
  }

  await addCompetitors(creator.id, [handle]);
  await queueRefresh(creator.id);
  refresh();
  return { status: "added", message: `Added @${handle}. Its recent posts are being pulled now.` };
}

export async function removeAccount(formData: FormData): Promise<void> {
  const creator = await requireOnboardedCreator();
  const id = idSchema.safeParse(formData.get("competitorId"));
  if (id.success) await removeCompetitor(creator.id, id.data);
  refresh();
}

/** "Refresh now": pulls the latest posts for every tracked account. */
export async function refreshAccounts(): Promise<void> {
  const creator = await requireOnboardedCreator();
  await queueRefresh(creator.id);
  refresh();
}
