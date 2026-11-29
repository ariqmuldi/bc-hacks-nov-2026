// Where each campaign or perk shows up on the Promotions page.
import { zonedParts, zonedTimeToUtc } from "@/lib/time";

export type PromotionGroup =
  /** Running now: automations that are on, perks inside their window. */
  | "running"
  /** Will start later: scheduled broadcasts and perks. */
  | "scheduled"
  /** Already sent, still inside the window where returning visits count toward its results. */
  | "measuring"
  /** Switched off, including starters nobody has turned on. */
  | "off"
  | "draft"
  | "past"
  /** Welcome and Reward ready: answers to what the customer did, not promotions. */
  | "card_update";

type CampaignLike = {
  kind: "automation" | "broadcast";
  status: "draft" | "active" | "paused" | "scheduled" | "sent" | "archived";
  messageKind: "transactional" | "marketing";
  sentAt: Date | null;
  conversionWindowDays: number;
};

const DAY_MS = 86_400_000;

export function campaignGroup(campaign: CampaignLike, now: Date): PromotionGroup {
  if (campaign.messageKind === "transactional") return "card_update";
  switch (campaign.status) {
    case "active":
      return "running";
    case "paused":
      return "off";
    case "scheduled":
      return "scheduled";
    case "draft":
      return "draft";
    case "archived":
      return "past";
    case "sent": {
      if (!campaign.sentAt) return "past";
      const measuredUntil = campaign.sentAt.getTime() + campaign.conversionWindowDays * DAY_MS;
      return measuredUntil > now.getTime() ? "measuring" : "past";
    }
  }
}

/**
 * The next time a weekly promotion's window opens, in the business's time zone. If a window is
 * open right now, returns now with `running: true`. Looks at most a week ahead.
 */
export function nextWindowStart(
  trigger: { weekdays: number[]; startHour: number; endHour: number },
  now: Date,
  timeZone: string,
): { at: Date; running: boolean } | null {
  for (let offset = 0; offset <= 7; offset++) {
    const day = zonedParts(new Date(now.getTime() + offset * DAY_MS), timeZone);
    if (!trigger.weekdays.includes(day.weekday)) continue;
    const start = zonedTimeToUtc(timeZone, day.year, day.month, day.day, trigger.startHour, 0);
    const end = zonedTimeToUtc(timeZone, day.year, day.month, day.day, trigger.endHour, 0);
    if (end.getTime() <= now.getTime()) continue;
    return start.getTime() > now.getTime() ? { at: start, running: false } : { at: now, running: true };
  }
  return null;
}

export function perkGroup(status: "active" | "scheduled" | "ended"): PromotionGroup {
  return status === "active" ? "running" : status === "scheduled" ? "scheduled" : "past";
}
