// The business details printed on a wallet pass, kept in one list so a profile or
// settings save knows when existing cards need a quiet refresh. The design and the
// program have their own save paths, which always refresh.
import type { DayHours } from "@/lib/db/json-types";

/**
 * Every business profile column the Apple and Google pass builders read
 * (`wallet/apple-pass.ts`, `wallet/google.ts`). Add a column here when a builder
 * starts reading it.
 */
export const PASS_PROFILE_FIELDS = ["name", "hours", "address", "city", "phone", "latitude", "longitude"] as const;

export type PassProfileField = (typeof PASS_PROFILE_FIELDS)[number];

export type PassProfile = {
  name: string;
  hours: DayHours[] | null;
  address: string;
  city: string;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
};

function sameHours(a: DayHours[] | null, b: DayHours[] | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.length !== b.length) return false;
  // Compared field by field: jsonb doesn't keep key order, so JSON text can differ for equal hours.
  return a.every((day, index) => day.opens === b[index].opens && day.closes === b[index].closes);
}

/** True when a profile save changes something a customer can see on their pass. */
export function passProfileChanged(before: PassProfile, after: PassProfile): boolean {
  return PASS_PROFILE_FIELDS.some((field) =>
    field === "hours" ? !sameHours(before.hours, after.hours) : before[field] !== after[field],
  );
}

/** True when a settings save changes the pass: only the "Powered by Loop" line is printed on it. */
export function passSettingsChanged(
  before: { showPoweredBy?: boolean },
  after: { showPoweredBy?: boolean },
): boolean {
  return Boolean(before.showPoweredBy) !== Boolean(after.showPoweredBy);
}
