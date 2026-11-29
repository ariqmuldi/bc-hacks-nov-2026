"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requirePermission, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { MESSAGE_HARD_LIMIT } from "@/lib/domain/message-text";
import { skipReasonLabel } from "@/lib/services/campaigns";
import { adjustStamps, grantReward, resetCardStamps, voidReward } from "@/lib/services/cards";
import { normalizeTags, sendDirectMessage, setCardBlocked, updateCardNotes } from "@/lib/services/customer-actions";
import { formatDateTime } from "@/lib/time";
import { FRIENDLY_ERRORS } from "@/lib/form-errors";

export type ProfileActionState = { ok: boolean; message: string } | null;

const id = z.string().min(1).max(64);
const reason = z.string().trim().min(3, "Add a short reason (at least 3 characters).").max(200);

function firstIssue(error: z.ZodError): ProfileActionState {
  return { ok: false, message: error.issues[0]?.message ?? "Check the form and try again." };
}

const adjustSchema = z.object({
  cardId: id,
  direction: z.enum(["add", "remove"]),
  amount: z.coerce.number().int().min(1, "Enter a number from 1 to 20.").max(20, "Enter a number from 1 to 20."),
  reason,
});

/** Adds or removes stamps by hand (DASH-07). The reason is required and logged. */
export async function adjustStampsAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business, user } = await requirePermission("customers");
  const parsed = adjustSchema.safeParse({
    cardId: formData.get("cardId"),
    direction: formData.get("direction"),
    amount: formData.get("amount"),
    reason: formData.get("reason"),
  }, FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const result = await adjustStamps(await getDb(), {
    businessId: business.id,
    cardId: parsed.data.cardId,
    delta: parsed.data.direction === "add" ? parsed.data.amount : -parsed.data.amount,
    reason: parsed.data.reason,
    actor: userActor(user),
    notify: formData.get("notify") === "on",
    now: new Date(),
  });
  if (!result.ok) {
    return {
      ok: false,
      message: result.reason === "no_change" ? "This card has no stamps to remove." : "That customer wasn't found.",
    };
  }
  refresh();
  const count = Math.abs(result.appliedDelta);
  return {
    ok: true,
    message: `${result.appliedDelta > 0 ? "Added" : "Removed"} ${count} stamp${count === 1 ? "" : "s"}.${
      result.rewardsEarned > 0 ? " That completed their card, so a reward was added." : ""
    }`,
  };
}

/** Starts the card over at 0 stamps and voids any rewards it has waiting. Logged like an adjustment. */
export async function resetStampsAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business, user } = await requirePermission("customers");
  const parsed = id.safeParse(formData.get("cardId"), FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const result = await resetCardStamps(await getDb(), {
    businessId: business.id,
    cardId: parsed.data,
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) {
    return {
      ok: false,
      message: result.reason === "no_change" ? "This card is already at 0 with no rewards waiting." : "That customer wasn't found.",
    };
  }
  refresh();
  return { ok: true, message: "The card is back to 0." };
}

const grantSchema = z.object({ cardId: id, reason });

export async function grantRewardAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business, user } = await requirePermission("customers");
  const parsed = grantSchema.safeParse({ cardId: formData.get("cardId"), reason: formData.get("reason") }, FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const result = await grantReward(await getDb(), {
    businessId: business.id,
    cardId: parsed.data.cardId,
    reason: parsed.data.reason,
    actor: userActor(user),
    notify: formData.get("notify") === "on",
    now: new Date(),
  });
  if (!result.ok) return { ok: false, message: "That customer wasn't found." };
  refresh();
  return { ok: true, message: `Added a ${result.reward.title.toLowerCase()} to their card.` };
}

const voidSchema = z.object({ rewardId: id, reason });

export async function voidRewardAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business, user } = await requirePermission("customers");
  const parsed = voidSchema.safeParse({ rewardId: formData.get("rewardId"), reason: formData.get("reason") }, FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const result = await voidReward(await getDb(), {
    businessId: business.id,
    rewardId: parsed.data.rewardId,
    reason: parsed.data.reason,
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) return { ok: false, message: "That reward was already used or voided." };
  refresh();
  return { ok: true, message: "Reward voided." };
}

const blockSchema = z.object({ cardId: id, blocked: z.enum(["true", "false"]), reason });

export async function setBlockedAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business, user } = await requirePermission("customers");
  const parsed = blockSchema.safeParse({
    cardId: formData.get("cardId"),
    blocked: formData.get("blocked"),
    reason: formData.get("reason"),
  }, FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const blocked = parsed.data.blocked === "true";
  const result = await setCardBlocked(await getDb(), {
    businessId: business.id,
    cardId: parsed.data.cardId,
    blocked,
    reason: parsed.data.reason,
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) return { ok: false, message: "That customer wasn't found." };
  refresh();
  return { ok: true, message: blocked ? "Card blocked. It can't earn or redeem until you unblock it." : "Card unblocked." };
}

const messageSchema = z.object({
  cardId: id,
  body: z
    .string()
    .trim()
    .min(5, "Write a message of at least 5 characters.")
    .max(MESSAGE_HARD_LIMIT, `Keep it under ${MESSAGE_HARD_LIMIT} characters.`),
});

/** One message to one customer, through the same limits as any campaign. */
export async function sendMessageAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business, program, user } = await requirePermission("customers");
  const parsed = messageSchema.safeParse({ cardId: formData.get("cardId"), body: formData.get("body") }, FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const result = await sendDirectMessage(await getDb(), {
    business,
    program,
    cardId: parsed.data.cardId,
    body: parsed.data.body,
    actor: userActor(user),
    now: new Date(),
  });
  if (result.status === "not_found") return { ok: false, message: "That customer wasn't found." };
  refresh();
  if (result.status === "skipped") {
    return { ok: false, message: `Not sent. ${skipReasonLabel(result.reason)}.` };
  }
  if (result.status === "queued") {
    return {
      ok: true,
      message: `It's quiet hours, so this will go out at ${formatDateTime(result.until, business.timezone)}.`,
    };
  }
  return { ok: true, message: "Sent. It's now on their card and lock screen." };
}

const notesSchema = z.object({ cardId: id, notes: z.string().max(2000), tags: z.string().max(400) });

export async function saveNotesAction(_previous: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const { business } = await requirePermission("customers");
  const parsed = notesSchema.safeParse({
    cardId: formData.get("cardId"),
    notes: formData.get("notes") ?? "",
    tags: formData.get("tags") ?? "",
  }, FRIENDLY_ERRORS);
  if (!parsed.success) return firstIssue(parsed.error);
  const result = await updateCardNotes(await getDb(), {
    businessId: business.id,
    cardId: parsed.data.cardId,
    notes: parsed.data.notes,
    tags: normalizeTags(parsed.data.tags),
    now: new Date(),
  });
  if (!result.ok) return { ok: false, message: "That customer wasn't found." };
  refresh();
  return { ok: true, message: "Saved." };
}
