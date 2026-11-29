// Time helpers that work in a business's own time zone. No Node or browser APIs
// beyond Intl, so this file is safe to import from server and client code.
import type { BusinessHours } from "@/lib/db/json-types";

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday. */
  weekday: number;
};

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** The wall-clock date and time of an instant in a time zone. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const part of partsFormatter(timeZone).formatToParts(date)) out[part.type] = part.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday ?? "Sun"] ?? 0,
  };
}

/** Milliseconds to add to a UTC instant to get the zone's wall-clock time. */
export function zoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant at which the given wall-clock time occurs in a time zone. */
export function zonedTimeToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  // Two passes handle days on which the offset changes (daylight saving).
  let instant = guess - zoneOffsetMs(new Date(guess), timeZone);
  instant = guess - zoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/** Local midnight at the start of the day containing `date`. */
export function startOfZonedDay(date: Date, timeZone: string): Date {
  const p = zonedParts(date, timeZone);
  return zonedTimeToUtc(timeZone, p.year, p.month, p.day);
}

/** Local midnight on the first day of the month containing `date`. */
export function startOfZonedMonth(date: Date, timeZone: string): Date {
  const p = zonedParts(date, timeZone);
  return zonedTimeToUtc(timeZone, p.year, p.month, 1);
}

/** Whether an hour falls in a window that may wrap past midnight (e.g. 21 → 9). */
export function hourInWindow(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false;
  if (startHour < endHour) return hour >= startHour && hour < endHour;
  return hour >= startHour || hour < endHour;
}

export function isQuietHours(date: Date, timeZone: string, startHour: number, endHour: number): boolean {
  return hourInWindow(zonedParts(date, timeZone).hour, startHour, endHour);
}

/** The next instant at which quiet hours are over. Returns `date` when it is not quiet now. */
export function quietHoursEnd(date: Date, timeZone: string, startHour: number, endHour: number): Date {
  if (!isQuietHours(date, timeZone, startHour, endHour)) return date;
  const p = zonedParts(date, timeZone);
  const today = zonedTimeToUtc(timeZone, p.year, p.month, p.day, endHour);
  if (today.getTime() > date.getTime()) return today;
  const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day) + DAY_MS);
  return zonedTimeToUtc(timeZone, tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), endHour);
}

export function daysBetween(earlier: Date, later: Date): number {
  return (later.getTime() - earlier.getTime()) / DAY_MS;
}

function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** "07:00" → "7:00 AM". */
export function formatClock(value: string): string {
  const minutes = parseClock(value);
  if (minutes === null) return value;
  const hour24 = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** null when the business has not set hours. */
export function isOpenNow(hours: BusinessHours | null | undefined, timeZone: string, now: Date): boolean | null {
  if (!hours || hours.length !== 7) return null;
  const p = zonedParts(now, timeZone);
  const nowMinutes = p.hour * 60 + p.minute;
  const today = hours[p.weekday];
  if (today?.opens && today.closes) {
    const opens = parseClock(today.opens);
    const closes = parseClock(today.closes);
    if (opens !== null && closes !== null) {
      if (closes > opens && nowMinutes >= opens && nowMinutes < closes) return true;
      // Closes after midnight.
      if (closes <= opens && nowMinutes >= opens) return true;
    }
  }
  // Still open from a late-night shift that started yesterday.
  const yesterday = hours[(p.weekday + 6) % 7];
  if (yesterday?.opens && yesterday.closes) {
    const opens = parseClock(yesterday.opens);
    const closes = parseClock(yesterday.closes);
    if (opens !== null && closes !== null && closes <= opens && nowMinutes < closes) return true;
  }
  return false;
}

/** "7:00 AM – 6:00 PM", "Closed", or null when hours are not set. */
export function todayHoursLabel(hours: BusinessHours | null | undefined, timeZone: string, now: Date): string | null {
  if (!hours || hours.length !== 7) return null;
  const today = hours[zonedParts(now, timeZone).weekday];
  if (!today?.opens || !today.closes) return "Closed";
  return `${formatClock(today.opens)} – ${formatClock(today.closes)}`;
}

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "just now", "5 min ago", "3 h ago", "2 days ago", or a date for older instants. */
export function formatRelative(date: Date, now: Date): string {
  const diff = now.getTime() - date.getTime();
  if (diff < 0) return formatFuture(date, now);
  if (diff < 45_000) return "just now";
  if (diff < HOUR_MS) return `${Math.max(1, Math.round(diff / MINUTE_MS))} min ago`;
  if (diff < DAY_MS) return `${Math.round(diff / HOUR_MS)} h ago`;
  const days = Math.round(diff / DAY_MS);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return formatShortDate(date);
}

function formatFuture(date: Date, now: Date): string {
  const diff = date.getTime() - now.getTime();
  if (diff < HOUR_MS) return `in ${Math.max(1, Math.round(diff / MINUTE_MS))} min`;
  if (diff < DAY_MS) return `in ${Math.round(diff / HOUR_MS)} h`;
  const days = Math.round(diff / DAY_MS);
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

export function formatShortDate(date: Date, timeZone = "America/Vancouver"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(date);
}

export function formatDayMonth(date: Date, timeZone = "America/Vancouver"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, month: "short", day: "numeric" }).format(date);
}

export function formatDateTime(date: Date, timeZone = "America/Vancouver"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatTime(date: Date, timeZone = "America/Vancouver"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, hour: "numeric", minute: "2-digit" }).format(date);
}

export function formatWeekday(date: Date, timeZone = "America/Vancouver"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, weekday: "long" }).format(date);
}

/**
 * A short name for a time zone that reads well anywhere in it: "Pacific time" for both
 * Vancouver and Kelowna, rather than the city in the zone's id. Falls back to that city
 * ("Tokyo time") when there's no generic name, or the zone id when Intl doesn't know it.
 * Pass the current time: names can differ for dates when a zone followed other rules.
 */
export function timeZoneLabel(timeZone: string, date: Date): string {
  const city = `${timeZone.split("/").pop()?.replace(/_/g, " ") ?? timeZone} time`;
  try {
    const name = new Intl.DateTimeFormat("en-CA", { timeZone, timeZoneName: "longGeneric" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value;
    // Zones without a generic name come back as an offset such as "GMT+09:00".
    if (!name || /^(GMT|UTC)/.test(name)) return city;
    return name.replace(/ Time$/, " time");
  } catch {
    return city;
  }
}
