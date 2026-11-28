import "server-only";
import { and, eq } from "drizzle-orm";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { auditLog, cards } from "@/lib/db/schema";
import type { Business, Message, Program } from "@/lib/db/schema";
import { decideSend } from "@/lib/domain/guardrails";
import type { SkipReason } from "@/lib/domain/guardrails";
import { renderTemplate } from "@/lib/domain/message-text";
import { newId } from "@/lib/ids";
import { messageVars } from "./automations";
import { queueCardDelivery } from "./delivery";
import { marketingSentLast7Days, recordSentMessage, recordUnsentMessage } from "./messaging";

/**
 * Blocks or unblocks a card (DASH-10). A blocked card keeps its history but can't
 * earn stamps, redeem rewards or receive messages until it is unblocked.
 */
export async function setCardBlocked(
  db: Db,
  input: { businessId: string; cardId: string; blocked: boolean; reason: string; actor: Actor; now: Date },
): Promise<{ ok: boolean }> {
  return db.transaction(async (tx) => {
    const [card] = await tx
      .select({ id: cards.id, blockedAt: cards.blockedAt })
      .from(cards)
      .where(and(eq(cards.id, input.cardId), eq(cards.businessId, input.businessId)))
      .limit(1);
    if (!card) return { ok: false };
    if ((card.blockedAt !== null) === input.blocked) return { ok: true };
    await tx
      .update(cards)
      .set({ blockedAt: input.blocked ? input.now : null, updatedAt: input.now })
      .where(eq(cards.id, card.id));
    await tx.insert(auditLog).values({
      id: newId("aud"),
      businessId: input.businessId,
      actorType: input.actor.type,
      actorId: input.actor.id,
      actorName: input.actor.name,
      action: input.blocked ? "card.block" : "card.unblock",
      targetType: "card",
      targetId: card.id,
      summary: `${input.blocked ? "Blocked" : "Unblocked"} a card: ${input.reason}`,
      createdAt: input.now,
    });
    return { ok: true };
  });
}

/** Cleans free-form tags: trimmed, lower-case, no duplicates, at most 8. */
export function normalizeTags(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(/[,\n]/)) {
    const tag = part.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 24);
    if (tag) seen.add(tag);
    if (seen.size >= 8) break;
  }
  return [...seen];
}

/** Saves private notes and tags on a customer (DASH-09). Customers never see these. */
export async function updateCardNotes(
  db: Db,
  input: { businessId: string; cardId: string; notes: string; tags: string[]; now: Date },
): Promise<{ ok: boolean }> {
  const updated = await db
    .update(cards)
    .set({ notes: input.notes.trim().slice(0, 2000) || null, tags: input.tags, updatedAt: input.now })
    .where(and(eq(cards.id, input.cardId), eq(cards.businessId, input.businessId)))
    .returning({ id: cards.id });
  return { ok: updated.length > 0 };
}

export type DirectMessageResult =
  | { status: "sent"; message: Message }
  | { status: "queued"; until: Date }
  | { status: "skipped"; reason: SkipReason }
  | { status: "not_found" };

/**
 * Sends one promotional message to one customer. It goes through exactly the same
 * guardrails as a campaign (consent, weekly limit, quiet hours) and tells the caller
 * what happened, so nobody can use this to get around the limits (AUTO-19 to AUTO-23).
 */
export async function sendDirectMessage(
  db: Db,
  input: { business: Business; program: Program; cardId: string; body: string; actor: Actor; now: Date },
): Promise<DirectMessageResult> {
  const { business, program, now } = input;
  const result = await db.transaction(async (tx): Promise<DirectMessageResult> => {
    const [card] = await tx
      .select()
      .from(cards)
      .where(and(eq(cards.id, input.cardId), eq(cards.businessId, business.id)))
      .for("update")
      .limit(1);
    if (!card) return { status: "not_found" };
    const body = renderTemplate(input.body, messageVars({ business, program }, card));
    const base = { businessId: business.id, cardId: card.id, body, kind: "marketing" as const, now };
    const decision = decideSend({
      kind: "marketing",
      marketingOptIn: card.marketingOptIn,
      removed: card.removedAt !== null,
      blocked: card.blockedAt !== null,
      marketingSentLast7Days: await marketingSentLast7Days(tx, card.id, now),
      capPerWeek: business.settings.marketingCapPerWeek,
      now,
      timeZone: business.timezone,
      quietHoursStart: business.settings.quietHoursStart,
      quietHoursEnd: business.settings.quietHoursEnd,
      respectQuietHours: true,
    });
    await tx.insert(auditLog).values({
      id: newId("aud"),
      businessId: business.id,
      actorType: input.actor.type,
      actorId: input.actor.id,
      actorName: input.actor.name,
      action: "card.message",
      targetType: "card",
      targetId: card.id,
      summary: `Wrote to one customer (${decision.action === "send" ? "sent" : decision.action === "defer" ? "waiting for quiet hours to end" : `not sent: ${decision.reason}`})`,
      createdAt: now,
    });
    if (decision.action === "skip") {
      await recordUnsentMessage(tx, { ...base, status: "skipped", skipReason: decision.reason });
      return { status: "skipped", reason: decision.reason };
    }
    if (decision.action === "defer") {
      // The scheduled automation run delivers queued messages once quiet hours end.
      await recordUnsentMessage(tx, { ...base, status: "queued", scheduledFor: decision.until });
      return { status: "queued", until: decision.until };
    }
    return { status: "sent", message: await recordSentMessage(tx, base) };
  });
  if (result.status === "sent") queueCardDelivery(input.cardId, result.message.id);
  return result;
}
