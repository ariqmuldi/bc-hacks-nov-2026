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

/**
 * Owners never type braces. The editor shows readable tags like "[First name]", which are
 * turned into the stored {first_name} form on the way in and back again for editing.
 */
export const FRIENDLY_TAGS: Array<{ key: string; label: string; description: string }> = [
  { key: "first_name", label: "First name", description: "The customer's first name, or \"there\" if we don't know it" },
  { key: "reward", label: "Reward", description: "Your reward, like \"free coffee\"" },
  { key: "remaining", label: "Stamps left", description: "How many more stamps they need" },
  { key: "stamps", label: "Stamps", description: "Stamps on their card now" },
  { key: "required", label: "Stamps needed", description: "Stamps a full card takes" },
  { key: "business", label: "Business name", description: "Your business name" },
  { key: "expiry_date", label: "Expiry date", description: "When their reward expires" },
];

const normalizeLabel = (label: string) => label.trim().toLowerCase().replace(/\s+/g, " ");

/** "{first_name}, your {reward}" → "[First name], your [Reward]". Unknown braces stay as written. */
export function toFriendlyTags(body: string): string {
  return body.replace(/\{(\w+)\}/g, (match, key: string) => {
    const tag = FRIENDLY_TAGS.find((item) => item.key === key);
    return tag ? `[${tag.label}]` : match;
  });
}

/** "[first name], your [Reward]" → "{first_name}, your {reward}". Case and spacing don't matter; other brackets stay. */
export function fromFriendlyTags(text: string): string {
  return text.replace(/\[([^\[\]]{1,30})\]/g, (match, label: string) => {
    const tag = FRIENDLY_TAGS.find((item) => normalizeLabel(item.label) === normalizeLabel(label));
    return tag ? `{${tag.key}}` : match;
  });
}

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

/** Welcome for a friend who joined through a member's invite and starts with bonus stamps. */
export function referredJoinMessage(business: string, stamps: number, required: number, rewardTitle: string): string {
  const remaining = Math.max(0, required - stamps);
  return `Welcome to ${business}! ${stamps}/${required} with your friend's bonus. ${remaining} more for a ${rewardInSentence(rewardTitle)}.`;
}

/** Tells a member that a friend they invited made a first visit, and what it earned them. */
export function referrerRewardMessage(
  bonusStamps: number,
  stamps: number,
  required: number,
  rewardTitle: string,
  rewardsEarned: number,
): string {
  const lead = "A friend you invited just visited!";
  if (rewardsEarned > 0) return `${lead} Your ${rewardInSentence(rewardTitle)} is ready.`;
  return `${lead} +${bonusStamps} stamp${bonusStamps === 1 ? "" : "s"}. ${stampMessage(stamps, required, rewardTitle)}`;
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
