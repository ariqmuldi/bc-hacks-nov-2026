// What an owner can pick under "When" in the promotion builder, and how each choice
// becomes a campaign trigger the automation engine already understands.
import type { CampaignTrigger, NearbySpot, WeeklyWindow } from "@/lib/db/json-types";
import { hourInWindow, zonedParts } from "@/lib/time";

/** Events a promotion can react to. Welcome and Reward ready are card updates, not promotions. */
export const PROMOTION_EVENTS = [
  "at_risk",
  "stamps_from_reward",
  "lapsed",
  "reward_expiring",
  "visit_milestone",
  "birthday",
  "became_vip",
] as const;
export type PromotionEvent = (typeof PROMOTION_EVENTS)[number];

type EventParam = { name: string; label: string; min: number; max: number; defaultValue: number };

export type EventOption = {
  label: string;
  /** Who it reaches, in words. These triggers pick their own people, so there's no audience to choose. */
  reaches: string;
  param: EventParam | null;
  /** Higher wins when someone qualifies for several promotions at once (AUTO-21). */
  priority: number;
  /** Minimum days before the same customer gets this promotion again. */
  cooldownDays: number;
};

// Priorities and cooldowns follow the matching starter in campaign-templates.ts.
export const EVENT_OPTIONS: Record<PromotionEvent, EventOption> = {
  at_risk: {
    label: "Someone is at risk",
    reaches: "Gone twice their usual gap without a visit.",
    param: null,
    priority: 70,
    cooldownDays: 30,
  },
  stamps_from_reward: {
    label: "Someone is close to a reward",
    reaches: "Visited in the last 3 weeks, not the last 2 days.",
    param: { name: "remaining", label: "Stamps away", min: 1, max: 3, defaultValue: 1 },
    priority: 80,
    cooldownDays: 14,
  },
  lapsed: {
    label: "Someone hasn't visited in a while",
    reaches: "Only people who just passed this mark.",
    param: { name: "days", label: "Days without a visit", min: 30, max: 180, defaultValue: 30 },
    priority: 60,
    cooldownDays: 60,
  },
  reward_expiring: {
    label: "A reward is about to expire",
    reaches: "Anyone with an unused reward.",
    param: { name: "daysBefore", label: "Days before it expires", min: 1, max: 30, defaultValue: 7 },
    priority: 75,
    cooldownDays: 0,
  },
  visit_milestone: {
    label: "Someone hits a visit milestone",
    reaches: "Sent right after the stamp.",
    param: { name: "visits", label: "Visit number", min: 2, max: 500, defaultValue: 10 },
    priority: 50,
    cooldownDays: 3650,
  },
  birthday: {
    label: "It's someone's birthday",
    reaches: "Members who shared their birthday.",
    param: null,
    priority: 85,
    cooldownDays: 300,
  },
  became_vip: {
    label: "Someone becomes a VIP",
    reaches: "Top 10% by visits, last 90 days.",
    param: null,
    priority: 55,
    cooldownDays: 180,
  },
};

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** Recurring promotions: like the Slow hours starter, but on the days and hours the owner picks. */
export const RECURRING_DEFAULTS = { priority: 40, cooldownDays: 1 } as const;

export type TriggerChoice = { trigger: CampaignTrigger; priority: number; cooldownDays: number };
export type TriggerResult = { ok: true; data: TriggerChoice } | { ok: false; fields: Record<string, string> };

type Getter = (name: string) => string | null;
type ListGetter = (name: string) => string[];

function wholeNumber(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value.trim())) return null;
  return Number(value.trim());
}

/** "When something happens": an event plus its one number, if it has one. */
export function parseEventTrigger(get: Getter): TriggerResult {
  const raw = get("event") ?? "";
  const event = PROMOTION_EVENTS.find((candidate) => candidate === raw);
  if (!event) return { ok: false, fields: { event: "Pick what should set it off." } };
  const option = EVENT_OPTIONS[event];
  const base = { priority: option.priority, cooldownDays: option.cooldownDays };

  let value = 0;
  if (option.param) {
    const parsed = wholeNumber(get(option.param.name));
    if (parsed === null || parsed < option.param.min || parsed > option.param.max) {
      return {
        ok: false,
        fields: { [option.param.name]: `Enter a whole number from ${option.param.min} to ${option.param.max}.` },
      };
    }
    value = parsed;
  }

  switch (event) {
    case "at_risk":
      return { ok: true, data: { ...base, trigger: { type: "at_risk" } } };
    case "stamps_from_reward":
      return { ok: true, data: { ...base, trigger: { type: "stamps_from_reward", remaining: value } } };
    case "lapsed":
      return { ok: true, data: { ...base, trigger: { type: "lapsed", days: value } } };
    case "reward_expiring":
      return { ok: true, data: { ...base, trigger: { type: "reward_expiring", daysBefore: value } } };
    case "visit_milestone":
      return { ok: true, data: { ...base, trigger: { type: "visit_milestone", visits: value } } };
    case "birthday":
      return { ok: true, data: { ...base, trigger: { type: "birthday" } } };
    case "became_vip":
      return { ok: true, data: { ...base, trigger: { type: "became_vip" } } };
  }
}

/** "Every week": the days (0 = Sunday) and the hours, in the business's time zone. End hour 24 means midnight. */
export function parseRecurringTrigger(get: Getter, getAll: ListGetter): TriggerResult {
  const fields: Record<string, string> = {};
  const weekdays = [...new Set(getAll("weekdays").map(wholeNumber))]
    .filter((day): day is number => day !== null && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
  if (weekdays.length === 0) fields.weekdays = "Pick at least one day.";

  const startHour = wholeNumber(get("startHour"));
  const endHour = wholeNumber(get("endHour"));
  if (startHour === null || startHour > 23) fields.startHour = "Pick a start time.";
  if (endHour === null || endHour < 1 || endHour > 24) fields.endHour = "Pick an end time.";
  else if (startHour !== null && endHour <= startHour) fields.endHour = "End after it starts, on the same day.";

  if (Object.keys(fields).length > 0 || startHour === null || endHour === null) return { ok: false, fields };
  return {
    ok: true,
    data: { ...RECURRING_DEFAULTS, trigger: { type: "time_window", weekdays, startHour, endHour } },
  };
}

/**
 * Nearby promotions: once a day at most per customer, ranked between "at risk" and
 * "reward expiring" when someone qualifies for several at once.
 */
export const NEARBY_DEFAULTS = { priority: 65, cooldownDays: 1 } as const;
/** iOS watches at most 20 places per app, across every business, so one promotion gets a few. */
export const NEARBY_MAX_SPOTS = 5;
/** Below about 100 m iOS can't tell reliably when someone has walked in. */
export const NEARBY_MIN_RADIUS = 100;
export const NEARBY_MAX_RADIUS = 1000;
export const NEARBY_DEFAULT_RADIUS = 200;
export const NEARBY_LABEL_MAX = 40;

/**
 * "When someone is near a spot": the spots arrive as JSON from the map picker, and the
 * optional hours reuse the weekly picker's fields when `nearbyHours` is "window".
 */
export function parseNearbyTrigger(get: Getter, getAll: ListGetter): TriggerResult {
  let raw: unknown;
  try {
    raw = JSON.parse(get("spots") ?? "[]");
  } catch {
    raw = null;
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, fields: { spots: "Drop at least one spot on the map." } };
  }
  if (raw.length > NEARBY_MAX_SPOTS) {
    return {
      ok: false,
      fields: { spots: `Use ${NEARBY_MAX_SPOTS} spots or fewer. Phones can only watch a few places at once.` },
    };
  }

  const spots: NearbySpot[] = [];
  for (const [index, item] of raw.entries()) {
    const value = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const latitude = Number(value.latitude);
    const longitude = Number(value.longitude);
    const radius = Number(value.radiusMeters);
    const label = typeof value.label === "string" ? value.label.trim() : "";
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return { ok: false, fields: { spots: "One of the spots isn't on the map. Drop it again." } };
    }
    if (!Number.isFinite(radius) || radius < NEARBY_MIN_RADIUS || radius > NEARBY_MAX_RADIUS) {
      return {
        ok: false,
        fields: { spots: `Each circle needs a radius from ${NEARBY_MIN_RADIUS} to ${NEARBY_MAX_RADIUS} m.` },
      };
    }
    if (label.length > NEARBY_LABEL_MAX) {
      return { ok: false, fields: { spots: `Keep spot names under ${NEARBY_LABEL_MAX} characters.` } };
    }
    spots.push({ id: `s${index + 1}`, label, latitude, longitude, radiusMeters: Math.round(radius) });
  }

  let activeHours: WeeklyWindow | null = null;
  if (get("nearbyHours") === "window") {
    const window = parseRecurringTrigger(get, getAll);
    if (!window.ok) return window;
    if (window.data.trigger.type !== "time_window") return { ok: false, fields: { weekdays: "Pick the hours." } };
    const { weekdays, startHour, endHour } = window.data.trigger;
    activeHours = { weekdays, startHour, endHour };
  }
  return { ok: true, data: { ...NEARBY_DEFAULTS, trigger: { type: "nearby", spots, activeHours } } };
}

/** Whether `date` falls inside a weekly window, in the business's time zone. */
export function isInWeeklyWindow(window: WeeklyWindow, date: Date, timeZone: string): boolean {
  const local = zonedParts(date, timeZone);
  return window.weekdays.includes(local.weekday) && hourInWindow(local.hour, window.startHour, window.endHour);
}

/** "Tue and Thu, 2 PM–4 PM", for lists. `hour` formats a whole hour in the owner's style. */
export function describeWindow(
  trigger: { weekdays: number[]; startHour: number; endHour: number },
  hour: (value: number) => string,
): string {
  const days = trigger.weekdays.map((day) => WEEKDAY_LABELS[day] ?? "?");
  const dayText =
    days.length === 7
      ? "Every day"
      : days.length === 5 && trigger.weekdays.join() === "1,2,3,4,5"
        ? "Weekdays"
        : days.length > 1
          ? `${days.slice(0, -1).join(", ")} and ${days.at(-1)}`
          : (days[0] ?? "");
  return `${dayText}, ${hour(trigger.startHour)}–${hour(trigger.endHour % 24)}`;
}
