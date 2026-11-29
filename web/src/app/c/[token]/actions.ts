"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseBackupDetails } from "@/components/customer/backup-details";
import type { CardView } from "@/components/customer/types";
import { DEVICE_COOKIE } from "@/lib/auth/cookies";
import { readDeviceToken, writeDeviceToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { joinProgram, markCardRemoved, setMarketingOptIn, updateCardProfile } from "@/lib/services/cards";
import { cardByAccessToken, toCardView } from "@/lib/services/customer-view";
import { adoptConsumer, linkBrowserToConsumer } from "@/lib/services/identity";
import { deleteConsumerData } from "@/lib/services/privacy";
import { consumeRateLimit } from "@/lib/services/rate-limit";

// Every action here is authorized by the card's access token: the secret in the web
// card link. Whoever holds the link holds the card, exactly like a paper card.

const tokenSchema = z.string().min(8).max(128);

async function loadCard(token: unknown) {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return null;
  const db = await getDb();
  const found = await cardByAccessToken(db, parsed.data);
  return found ? { db, ...found } : null;
}

/** Changes to one card are limited so a leaked link can't be used to hammer it. */
async function allowChange(cardId: string): Promise<boolean> {
  const db = await getDb();
  return (await consumeRateLimit(db, `card-change:${cardId}`, 30, 60)).allowed;
}

/** The card as it is right now, for the live view's polling. */
export async function getCardSnapshot(token: string): Promise<CardView | null> {
  const found = await loadCard(token);
  if (!found) return null;
  return toCardView(found.db, found.card, found.ctx, new Date());
}

export type LinkState =
  | { status: "missing" | "already_linked" | "linked" | "adopted" }
  | { status: "conflict"; otherCards: number };

/**
 * Runs when a card link is opened: makes this browser recognize the card's owner, so
 * the next tap at the counter finds the card. If this browser already holds other
 * cards under a different identity, it asks first instead of merging silently.
 */
export async function linkDeviceAction(token: string): Promise<LinkState> {
  const found = await loadCard(token);
  if (!found || found.card.removedAt) return { status: "missing" };
  const outcome = await linkBrowserToConsumer(found.db, await readDeviceToken(), found.card.consumerId);
  if (outcome.status === "linked") {
    await writeDeviceToken(outcome.deviceToken);
    return { status: "linked" };
  }
  return outcome;
}

/** The customer said yes to using this card on a phone that already holds other cards. */
export async function adoptCardAction(token: string): Promise<{ ok: boolean }> {
  const found = await loadCard(token);
  if (!found || found.card.removedAt) return { ok: false };
  if (!(await allowChange(found.card.id))) return { ok: false };
  const outcome = await adoptConsumer(found.db, await readDeviceToken(), found.card.consumerId);
  if (outcome.status === "linked") await writeDeviceToken(outcome.deviceToken);
  return { ok: true };
}

export async function setPromotionsAction(token: string, optIn: boolean): Promise<{ ok: boolean; optIn: boolean }> {
  const found = await loadCard(token);
  if (!found) return { ok: false, optIn };
  if (!(await allowChange(found.card.id))) return { ok: false, optIn: found.card.marketingOptIn };
  const updated = await setMarketingOptIn(found.db, found.card.id, Boolean(optIn), new Date());
  return { ok: updated !== null, optIn: updated?.marketingOptIn ?? found.card.marketingOptIn };
}

export type BackupState = { ok: boolean; message: string; fields?: Record<string, string> } | null;

/** Saves the optional details a customer chooses to share (SEC-09). Empty fields clear what was stored. */
export async function saveBackupAction(_previous: BackupState, formData: FormData): Promise<BackupState> {
  const found = await loadCard(formData.get("token"));
  if (!found) return { ok: false, message: "We couldn't find this card anymore." };
  const parsed = parseBackupDetails({
    firstName: String(formData.get("firstName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    email: String(formData.get("email") ?? ""),
    birthdayMonth: Number(formData.get("birthdayMonth")) || null,
    birthdayDay: Number(formData.get("birthdayDay")) || null,
  });
  if (!parsed.ok) return { ok: false, message: "Check the highlighted details.", fields: parsed.fields };
  if (!(await allowChange(found.card.id))) return { ok: false, message: "Too many changes. Try again in a minute." };

  await updateCardProfile(found.db, found.card.id, parsed.details, new Date());
  refresh();
  return { ok: true, message: "Saved." };
}

/** Leaves the program. Stamps are kept in case they come back; messages stop. */
export async function leaveProgramAction(token: string): Promise<void> {
  const found = await loadCard(token);
  if (!found) return;
  await markCardRemoved(found.db, found.card.id, new Date());
  refresh();
}

export async function rejoinAction(formData: FormData): Promise<void> {
  const found = await loadCard(formData.get("token"));
  if (!found || !found.card.removedAt) return;
  await joinProgram(found.db, {
    ctx: found.ctx,
    consumerId: found.card.consumerId,
    source: found.card.source,
    isVisit: false,
    marketingOptIn: found.card.marketingOptIn,
    now: new Date(),
  });
  refresh();
}

/**
 * Deletes this person everywhere (SEC-13): every card at every business, with its
 * stamps, rewards, history and messages. This browser forgets them too.
 */
export async function deleteMyDataAction(token: string): Promise<void> {
  const found = await loadCard(token);
  if (!found) redirect("/wallet");
  await deleteConsumerData(found.db, found.card.consumerId);
  (await cookies()).delete(DEVICE_COOKIE);
  redirect("/wallet?deleted=1");
}
