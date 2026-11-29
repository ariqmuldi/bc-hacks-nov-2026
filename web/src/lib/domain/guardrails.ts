// Messaging guardrails (PRD §8.5): frequency cap, quiet hours, consent. Pure logic.
import type { CampaignVariant } from "@/lib/db/json-types";
import { isQuietHours, quietHoursEnd } from "@/lib/time";

export type SkipReason =
  | "opted_out"
  | "card_removed"
  | "blocked"
  | "frequency_cap"
  | "budget"
  | "cooldown"
  /** Only for messages that are pointless later, such as nearby alerts. Others wait instead. */
  | "quiet_hours";

export type SendDecision =
  | { action: "send" }
  | { action: "defer"; until: Date }
  | { action: "skip"; reason: SkipReason };

export type SendInput = {
  kind: "transactional" | "marketing";
  marketingOptIn: boolean;
  removed: boolean;
  blocked: boolean;
  /** Marketing messages actually sent to this card by this business in the last 7 days. */
  marketingSentLast7Days: number;
  capPerWeek: number;
  now: Date;
  timeZone: string;
  quietHoursStart: number;
  quietHoursEnd: number;
  /**
   * False for messages that answer something the customer just did (a stamp at 10pm
   * should confirm at 10pm). True for anything we send on our own schedule.
   */
  respectQuietHours: boolean;
};

export function decideSend(input: SendInput): SendDecision {
  if (input.blocked) return { action: "skip", reason: "blocked" };
  if (input.kind === "marketing") {
    if (input.removed) return { action: "skip", reason: "card_removed" };
    if (!input.marketingOptIn) return { action: "skip", reason: "opted_out" };
    if (input.marketingSentLast7Days >= input.capPerWeek) return { action: "skip", reason: "frequency_cap" };
  }
  if (
    input.respectQuietHours &&
    isQuietHours(input.now, input.timeZone, input.quietHoursStart, input.quietHoursEnd)
  ) {
    return { action: "defer", until: quietHoursEnd(input.now, input.timeZone, input.quietHoursStart, input.quietHoursEnd) };
  }
  return { action: "send" };
}

/** Stable 32-bit FNV-1a hash, so a card always lands in the same bucket for a campaign. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** A number from 0 to 9999 that is fixed for the given parts. */
export function bucketOf(...parts: string[]): number {
  return hash(parts.join("|")) % 10_000;
}

/** Whether this card is in the campaign's holdout group, which gets nothing (AUTO-17). */
export function isHoldout(cardId: string, campaignId: string, holdoutPercent: number): boolean {
  if (holdoutPercent <= 0) return false;
  return bucketOf("holdout", campaignId, cardId) < Math.min(100, holdoutPercent) * 100;
}

/** Picks the A/B variant for this card, weighted, and always the same one (AUTO-16). */
export function pickVariant(cardId: string, campaignId: string, variants: CampaignVariant[]): CampaignVariant {
  if (variants.length === 0) throw new Error("A campaign needs at least one message variant.");
  const totalWeight = variants.reduce((sum, variant) => sum + Math.max(0, variant.weight), 0);
  if (totalWeight <= 0) return variants[0];
  let point = (bucketOf("variant", campaignId, cardId) / 10_000) * totalWeight;
  for (const variant of variants) {
    point -= Math.max(0, variant.weight);
    if (point < 0) return variant;
  }
  return variants[variants.length - 1];
}
