// Pure helpers for staff mode and the setup pages. No server imports, so client
// components and tests can use them directly.
import type { BusinessHours, DayHours } from "@/lib/db/json-types";

const SCAN_CODE = /LP[-\s]?([2-9A-HJ-NP-TV-Z]{4})[-\s]?([2-9A-HJ-NP-TV-Z]{4})/;
const BARE_CODE = /^([2-9A-HJ-NP-TV-Z]{4})[-\s]?([2-9A-HJ-NP-TV-Z]{4})$/;

/**
 * Pulls a card code such as `LP-7K2M-9QXD` out of whatever was scanned or typed:
 * the code itself in any casing or spacing, the eight characters without the
 * prefix, or a longer text or link that contains the code.
 */
export function extractScanCode(text: string): string | null {
  const upper = text.trim().toUpperCase();
  const match = SCAN_CODE.exec(upper) ?? BARE_CODE.exec(upper);
  return match ? `LP-${match[1]}-${match[2]}` : null;
}

/** "12.50" or "$12.5" as cents. null when empty; undefined when it isn't a sensible amount. */
export function parseDollars(input: string | null | undefined): number | null | undefined {
  const text = (input ?? "").trim().replace(/^\$/, "").replace(/,/g, "");
  if (text === "") return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return undefined;
  return Math.round(Number(text) * 100);
}

export function centsToDollarsInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Reads the opening-hours editor: `hours.<day>.closed|opens|closes` for days 0 (Sunday) to 6. */
export function parseHoursForm(get: (name: string) => string | null): { hours: BusinessHours; error: string | null } {
  const hours: DayHours[] = [];
  for (let day = 0; day < 7; day++) {
    const closed = get(`hours.${day}.closed`) !== null;
    const opens = (get(`hours.${day}.opens`) ?? "").slice(0, 5);
    const closes = (get(`hours.${day}.closes`) ?? "").slice(0, 5);
    if (closed || (opens === "" && closes === "")) {
      hours.push({ opens: null, closes: null });
      continue;
    }
    if (!CLOCK.test(opens) || !CLOCK.test(closes)) {
      return { hours: [], error: "Enter an opening and a closing time for each open day, or mark the day closed." };
    }
    if (opens === closes) {
      return { hours: [], error: "Opening and closing times can't be the same." };
    }
    hours.push({ opens, closes });
  }
  return { hours, error: null };
}

/** Parses a `datetime-local` value ("2026-11-28T14:30") into its parts, or null. */
export function parseLocalDateTime(
  value: string | null | undefined,
): { year: number; month: number; day: number; hour: number; minute: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec((value ?? "").trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  return { year, month, day, hour, minute };
}

export type OfferStatus = "active" | "scheduled" | "ended";

export function offerStatus(offer: { active: boolean; startsAt: Date; endsAt: Date | null }, now: Date): OfferStatus {
  if (!offer.active) return "ended";
  if (offer.endsAt && offer.endsAt.getTime() <= now.getTime()) return "ended";
  if (offer.startsAt.getTime() > now.getTime()) return "scheduled";
  return "active";
}
