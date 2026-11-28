// Message wording. Lock-screen notifications are short, so every message is one or two
// plain sentences. Shared by server and client code (the campaign editor previews text).
import { lowerFirst } from "@/lib/format";

/** Longer messages get cut off on the lock screen (AUTO-15). */
export const MESSAGE_MAX_LENGTH = 110;
export const MESSAGE_HARD_LIMIT = 178;

export type MessageVars = {
  business: string;
  firstName: string | null;
  stamps: number;
  required: number;
  /** Reward title in sentence position, e.g. "free coffee". */
  reward: string;
  expiryDate?: string | null;
};

export const PLACEHOLDERS: Array<{ token: string; meaning: string }> = [
  { token: "{business}", meaning: "Your business name" },
  { token: "{first_name}", meaning: "Customer's first name, or \"there\"" },
  { token: "{stamps}", meaning: "Stamps on their card" },
  { token: "{required}", meaning: "Stamps needed for a reward" },
  { token: "{remaining}", meaning: "Stamps still to go" },
  { token: "{reward}", meaning: "Your reward, e.g. \"free coffee\"" },
  { token: "{expiry_date}", meaning: "When their reward expires" },
];

export function rewardInSentence(rewardTitle: string): string {
  return lowerFirst(rewardTitle.trim());
}

/** Fills {placeholders}. Unknown placeholders are left as written so typos are visible. */
export function renderTemplate(body: string, vars: MessageVars): string {
  const remaining = Math.max(0, vars.required - vars.stamps);
  const values: Record<string, string> = {
    business: vars.business,
    first_name: vars.firstName ?? "there",
    stamps: String(vars.stamps),
    required: String(vars.required),
    remaining: String(remaining),
    reward: vars.reward,
    expiry_date: vars.expiryDate ?? "soon",
  };
  return body.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match).trim();
}

/** "7/10. 3 more for a free coffee." */
export function stampMessage(stamps: number, required: number, rewardTitle: string): string {
  const remaining = Math.max(0, required - stamps);
  const reward = rewardInSentence(rewardTitle);
  if (remaining === 1) return `${stamps}/${required}. Just 1 more for your ${reward}.`;
  return `${stamps}/${required}. ${remaining} more for a ${reward}.`;
}

export function stampWithBonusMessage(
  stamps: number,
  required: number,
  rewardTitle: string,
  bonusStamps: number,
  offerTitle: string,
): string {
  return `+${bonusStamps} bonus (${offerTitle}). ${stampMessage(stamps, required, rewardTitle)}`;
}

export function joinMessage(business: string, stamps: number, required: number, rewardTitle: string): string {
  const remaining = Math.max(0, required - stamps);
  return `Welcome to ${business}! ${stamps}/${required}. ${remaining} more for a ${rewardInSentence(rewardTitle)}.`;
}

export function rewardReadyMessage(rewardTitle: string): string {
  return `Your ${rewardInSentence(rewardTitle)} is ready. Grab it anytime.`;
}

export function redeemedMessage(rewardTitle: string, stamps: number, required: number): string {
  return `Enjoy your ${rewardInSentence(rewardTitle)}! Your card is at ${stamps}/${required}.`;
}

export function adjustedMessage(stamps: number, required: number): string {
  return `Your card was updated. You're at ${stamps}/${required}.`;
}

export function rewardGrantedMessage(rewardTitle: string): string {
  return `A ${rewardInSentence(rewardTitle)} was added to your card. Enjoy!`;
}

/** Trailing ellipsis when a message would be cut off on the lock screen. */
export function truncateForLockScreen(body: string): string {
  if (body.length <= MESSAGE_HARD_LIMIT) return body;
  return `${body.slice(0, MESSAGE_HARD_LIMIT - 1).trimEnd()}…`;
}
