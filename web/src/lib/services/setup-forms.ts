// Validation for the dashboard's setup forms (profile, messaging limits, program,
// offers). Pure functions: no database, no request, so the rules are easy to test.
import { z } from "zod";
import { CATEGORIES, OFFER_KINDS } from "@/lib/db/json-types";
import type { BusinessSettings, OfferKind } from "@/lib/db/json-types";
import { PLATFORM_MAX_MARKETING_PER_WEEK } from "@/lib/domain/defaults";
import { MAX_REFERRAL_STAMPS } from "@/lib/domain/referrals";
import { FRIENDLY_ERRORS } from "@/lib/form-errors";
import { formatMoney } from "@/lib/format";
import { zonedTimeToUtc } from "@/lib/time";
import type { ProfileInput, ProgramInput } from "./businesses";
import { parseDollars, parseHoursForm, parseLocalDateTime } from "./staff-utils";

export type Parsed<T> = { ok: true; data: T } | { ok: false; fields: Record<string, string> };
type Getter = (name: string) => string | null;

function text(get: Getter, name: string): string {
  return (get(name) ?? "").trim();
}

function wholeNumber(get: Getter, name: string): number | null {
  const raw = text(get, name);
  return /^-?\d+$/.test(raw) ? Number(raw) : null;
}

function issues(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return fields;
}

// --- Business profile (DASH-23) ----------------------------------------------------------------

const profileText = z.object({
  name: z.string().min(2, "Enter your business name.").max(60, "Keep the name under 60 characters."),
  category: z.enum(CATEGORIES, "Pick a category."),
  tagline: z.string().max(80, "Keep the tagline under 80 characters."),
  description: z.string().max(600, "Keep the description under 600 characters."),
  address: z.string().max(120, "Keep the address under 120 characters."),
  city: z.string().max(80, "Keep the city under 80 characters."),
  phone: z.string().max(30, "That phone number looks too long."),
});

export function parseProfileForm(get: Getter): Parsed<ProfileInput> {
  const parsed = profileText.safeParse({
    name: text(get, "name"),
    category: text(get, "category"),
    tagline: text(get, "tagline"),
    description: text(get, "description"),
    address: text(get, "address"),
    city: text(get, "city"),
    phone: text(get, "phone"),
  }, FRIENDLY_ERRORS);
  const fields: Record<string, string> = parsed.success ? {} : issues(parsed.error);

  const latitudeText = text(get, "latitude");
  const longitudeText = text(get, "longitude");
  let latitude: number | null = null;
  let longitude: number | null = null;
  if (latitudeText !== "" || longitudeText !== "") {
    latitude = Number(latitudeText);
    longitude = Number(longitudeText);
    if (latitudeText === "" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      fields.latitude = "Enter a latitude between -90 and 90, or clear both to hide the map pin.";
    }
    if (longitudeText === "" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      fields.longitude = "Enter a longitude between -180 and 180, or clear both to hide the map pin.";
    }
  }

  let website: string | null = null;
  const websiteText = text(get, "website");
  if (websiteText !== "") {
    const candidate = /^https?:\/\//i.test(websiteText) ? websiteText : `https://${websiteText}`;
    try {
      const url = new URL(candidate);
      if (!url.hostname.includes(".") || candidate.length > 200) throw new Error("not a site");
      website = url.toString();
    } catch {
      fields.website = "Enter a web address like yourcafe.com.";
    }
  }

  const average = parseDollars(get("avgOrderValue"));
  if (average === null || average === undefined || average < 50 || average > 100_000) {
    fields.avgOrderValue = "Enter a typical order between $0.50 and $1,000.";
  }

  const hours = parseHoursForm(get);
  if (hours.error) fields.hours = hours.error;

  if (!parsed.success || Object.keys(fields).length > 0 || average === null || average === undefined) {
    return { ok: false, fields };
  }
  return {
    ok: true,
    data: {
      ...parsed.data,
      latitude,
      longitude,
      phone: parsed.data.phone === "" ? null : parsed.data.phone,
      website,
      hours: hours.hours,
      avgOrderValueCents: average,
    },
  };
}

// --- Messaging limits (AUTO-19, AUTO-20, AUTO-17) -------------------------------------------------

export function parseGuardrailsForm(get: Getter, current: BusinessSettings): Parsed<BusinessSettings> {
  const fields: Record<string, string> = {};
  const cap = wholeNumber(get, "marketingCapPerWeek");
  if (cap === null || cap < 0 || cap > PLATFORM_MAX_MARKETING_PER_WEEK) {
    fields.marketingCapPerWeek = `Choose between 0 and ${PLATFORM_MAX_MARKETING_PER_WEEK} messages a week.`;
  }
  const quietStart = wholeNumber(get, "quietHoursStart");
  const quietEnd = wholeNumber(get, "quietHoursEnd");
  if (quietStart === null || quietStart < 0 || quietStart > 23) fields.quietHoursStart = "Pick an hour.";
  if (quietEnd === null || quietEnd < 0 || quietEnd > 23) fields.quietHoursEnd = "Pick an hour.";
  const holdout = wholeNumber(get, "holdoutPercent");
  if (holdout === null || holdout < 0 || holdout > 50) fields.holdoutPercent = "Enter a whole number from 0 to 50.";
  const window = wholeNumber(get, "conversionWindowDays");
  if (window === null || window < 1 || window > 30) fields.conversionWindowDays = "Enter 1 to 30 days.";
  const removal = Number(text(get, "removalPausePercent"));
  if (!Number.isFinite(removal) || removal < 0.5 || removal > 20) {
    fields.removalPausePercent = "Enter a percentage from 0.5 to 20.";
  }
  if (
    Object.keys(fields).length > 0 ||
    cap === null ||
    quietStart === null ||
    quietEnd === null ||
    holdout === null ||
    window === null
  ) {
    return { ok: false, fields };
  }
  return {
    ok: true,
    data: {
      ...current,
      marketingCapPerWeek: cap,
      quietHoursStart: quietStart,
      quietHoursEnd: quietEnd,
      holdoutPercent: holdout,
      conversionWindowDays: window,
      removalPausePercent: removal,
      showPoweredBy: get("showPoweredBy") !== null,
    },
  };
}

// --- Program rules (PROG-01 to PROG-07) -------------------------------------------------------------

/** The program form as the browser holds it: every field a string. */
export type ProgramFormValues = {
  name: string;
  stampsRequired: string;
  stampsPerVisit: string;
  rewardTitle: string;
  rewardDescription: string;
  rewardValue: string;
  rewardCost: string;
  welcomeStamps: string;
  cooldownMinutes: string;
  dailyMaxStamps: string;
  /** Empty means rewards never expire. */
  rewardExpiryDays: string;
  terms: string;
  /** "true" or "false". */
  referralsEnabled: string;
  referralFriendStamps: string;
  referralReferrerStamps: string;
};

export function parseProgramForm(values: ProgramFormValues): Parsed<ProgramInput> {
  const get: Getter = (name) => (values as Record<string, string | undefined>)[name] ?? null;
  const fields: Record<string, string> = {};

  const name = text(get, "name");
  if (name.length < 2 || name.length > 40) fields.name = "Enter a card name of 2 to 40 characters.";
  const rewardTitle = text(get, "rewardTitle");
  if (rewardTitle.length < 2 || rewardTitle.length > 40) fields.rewardTitle = "Enter a reward of 2 to 40 characters.";
  const rewardDescription = text(get, "rewardDescription");
  if (rewardDescription.length > 140) fields.rewardDescription = "Keep this under 140 characters.";
  const terms = text(get, "terms");
  if (terms.length > 1000) fields.terms = "Keep the terms under 1,000 characters.";

  const stampsRequired = wholeNumber(get, "stampsRequired");
  if (stampsRequired === null || stampsRequired < 2 || stampsRequired > 30) {
    fields.stampsRequired = "Choose 2 to 30 stamps.";
  }
  const stampsPerVisit = wholeNumber(get, "stampsPerVisit");
  if (stampsPerVisit === null || stampsPerVisit < 1 || stampsPerVisit > 5) fields.stampsPerVisit = "Choose 1 to 5.";
  const welcomeStamps = wholeNumber(get, "welcomeStamps");
  if (welcomeStamps === null || welcomeStamps < 0 || welcomeStamps > 5) {
    fields.welcomeStamps = "Choose 0 to 5.";
  } else if (stampsRequired !== null && welcomeStamps >= stampsRequired) {
    fields.welcomeStamps = "The welcome stamps can't fill the whole card.";
  }
  const cooldownMinutes = wholeNumber(get, "cooldownMinutes");
  if (cooldownMinutes === null || cooldownMinutes < 0 || cooldownMinutes > 1440) {
    fields.cooldownMinutes = "Enter 0 to 1,440 minutes (a day).";
  }
  const dailyMaxStamps = wholeNumber(get, "dailyMaxStamps");
  // High enough for back-to-back demo taps; the cooldown is what stops real double taps.
  if (dailyMaxStamps === null || dailyMaxStamps < 1 || dailyMaxStamps > 1000) {
    fields.dailyMaxStamps = "Enter 1 to 1,000.";
  } else if (stampsPerVisit !== null && dailyMaxStamps < stampsPerVisit) {
    fields.dailyMaxStamps = "This can't be lower than the stamps given per visit.";
  }

  const rewardValue = parseDollars(get("rewardValue"));
  if (rewardValue === null || rewardValue === undefined || rewardValue > 100_000) {
    fields.rewardValue = "Enter the menu price, like 5.50.";
  }
  const rewardCost = parseDollars(get("rewardCost"));
  if (rewardCost === null || rewardCost === undefined || rewardCost > 100_000) {
    fields.rewardCost = "Enter what the reward costs you, like 1.20.";
  }

  const referralsEnabled = get("referralsEnabled") === "true";
  const referralFriendStamps = wholeNumber(get, "referralFriendStamps");
  if (referralFriendStamps === null || referralFriendStamps < 0 || referralFriendStamps > MAX_REFERRAL_STAMPS) {
    fields.referralFriendStamps = `Choose 0 to ${MAX_REFERRAL_STAMPS}.`;
  }
  const referralReferrerStamps = wholeNumber(get, "referralReferrerStamps");
  if (referralReferrerStamps === null || referralReferrerStamps < 0 || referralReferrerStamps > MAX_REFERRAL_STAMPS) {
    fields.referralReferrerStamps = `Choose 0 to ${MAX_REFERRAL_STAMPS}.`;
  } else if (referralsEnabled && referralFriendStamps === 0 && referralReferrerStamps === 0) {
    fields.referralReferrerStamps = "Give at least one side a stamp, or turn invites off.";
  }

  let rewardExpiryDays: number | null = null;
  if (text(get, "rewardExpiryDays") !== "") {
    rewardExpiryDays = wholeNumber(get, "rewardExpiryDays");
    if (rewardExpiryDays === null || rewardExpiryDays < 7 || rewardExpiryDays > 730) {
      fields.rewardExpiryDays = "Enter 7 to 730 days, or leave it empty for no expiry.";
    }
  }

  if (
    Object.keys(fields).length > 0 ||
    stampsRequired === null ||
    stampsPerVisit === null ||
    welcomeStamps === null ||
    cooldownMinutes === null ||
    dailyMaxStamps === null ||
    referralFriendStamps === null ||
    referralReferrerStamps === null ||
    rewardValue === null ||
    rewardValue === undefined ||
    rewardCost === null ||
    rewardCost === undefined
  ) {
    return { ok: false, fields };
  }
  return {
    ok: true,
    data: {
      name,
      stampsRequired,
      stampsPerVisit,
      rewardTitle,
      rewardDescription,
      rewardValueCents: rewardValue,
      rewardCostCents: rewardCost,
      welcomeStamps,
      cooldownMinutes,
      dailyMaxStamps,
      rewardExpiryDays,
      terms,
      referralsEnabled,
      referralFriendStamps,
      referralReferrerStamps,
    },
  };
}

const days = (count: number | null) => (count === null ? "never" : `${count} days`);

/** Plain-language list of what a save would change, shown before saving (PROG-07). */
export function describeProgramChanges(current: ProgramInput, next: ProgramInput): string[] {
  const changes: string[] = [];
  const note = (label: string, before: string | number, after: string | number) => {
    if (before !== after) changes.push(`${label}: ${before} → ${after}`);
  };
  note("Card name", current.name, next.name);
  note("Stamps for a reward", current.stampsRequired, next.stampsRequired);
  note("Stamps per visit", current.stampsPerVisit, next.stampsPerVisit);
  note("Reward", current.rewardTitle, next.rewardTitle);
  if (current.rewardDescription !== next.rewardDescription) changes.push("Reward description updated");
  note("Reward value", formatMoney(current.rewardValueCents), formatMoney(next.rewardValueCents));
  note("Reward cost to you", formatMoney(current.rewardCostCents), formatMoney(next.rewardCostCents));
  note("Welcome stamps", current.welcomeStamps, next.welcomeStamps);
  note("Minutes between stamps", current.cooldownMinutes, next.cooldownMinutes);
  note("Most stamps per day", current.dailyMaxStamps, next.dailyMaxStamps);
  note("Rewards expire after", days(current.rewardExpiryDays), days(next.rewardExpiryDays));
  if (current.terms !== next.terms) changes.push("Terms updated");
  if (current.referralsEnabled !== next.referralsEnabled) {
    changes.push(next.referralsEnabled ? "Friend invites turned on" : "Friend invites turned off");
  }
  if (next.referralsEnabled) {
    note("Bonus stamps for an invited friend", current.referralFriendStamps, next.referralFriendStamps);
    note("Stamps for the member who invited them", current.referralReferrerStamps, next.referralReferrerStamps);
  }
  return changes;
}

/** What members will notice, in one or two sentences. */
export function describeProgramImpact(
  current: ProgramInput,
  next: ProgramInput,
  impact: { members: number; wouldCompleteCard: number },
): string[] {
  const lines: string[] = [];
  const members = `${impact.members.toLocaleString("en-CA")} ${impact.members === 1 ? "member" : "members"}`;
  lines.push(`${members} keep every stamp and reward they already have.`);
  if (next.stampsRequired < current.stampsRequired) {
    lines.push(
      impact.wouldCompleteCard > 0
        ? `${impact.wouldCompleteCard.toLocaleString("en-CA")} of them already have ${next.stampsRequired} or more stamps. They earn the reward on their next visit.`
        : "Rewards come sooner for everyone from their next visit.",
    );
  } else if (next.stampsRequired > current.stampsRequired) {
    const extra = next.stampsRequired - current.stampsRequired;
    lines.push(
      `Members partway through a card will need ${extra} more ${extra === 1 ? "stamp" : "stamps"} than before for their next reward. Consider telling them why.`,
    );
  }
  if (current.rewardExpiryDays !== next.rewardExpiryDays) {
    lines.push("The new expiry applies to rewards earned from now on. Rewards already earned keep their date.");
  }
  if (current.rewardTitle !== next.rewardTitle) {
    lines.push("Rewards already earned keep their old name. New ones use the new name.");
  }
  const invitesChanged =
    current.referralsEnabled !== next.referralsEnabled ||
    current.referralFriendStamps !== next.referralFriendStamps ||
    current.referralReferrerStamps !== next.referralReferrerStamps;
  if (invitesChanged) {
    lines.push(
      next.referralsEnabled
        ? "New invites use the new bonuses. Friends who already joined keep the bonus they were promised."
        : "Invite links stop giving bonuses. Friends who already joined through one still earn their inviter a stamp on their first visit.",
    );
  }
  return lines;
}

// --- Offers (PROG-06) -----------------------------------------------------------------------------

export type OfferFormData = {
  title: string;
  description: string;
  kind: OfferKind;
  value: number;
  startsAt: Date;
  endsAt: Date | null;
  limitPerCard: number;
};

/** `startsAt` and `endsAt` come from datetime-local inputs and are read in the business's time zone. */
export function parseOfferForm(get: Getter, timeZone: string, now: Date): Parsed<OfferFormData> {
  const fields: Record<string, string> = {};
  const title = text(get, "title");
  if (title.length < 2 || title.length > 40) fields.title = "Enter a title of 2 to 40 characters.";
  const description = text(get, "description");
  if (description.length < 2 || description.length > 140) {
    fields.description = "Say what customers get, in up to 140 characters.";
  }
  const kindText = text(get, "kind");
  const kind = OFFER_KINDS.find((candidate) => candidate === kindText);
  if (!kind) fields.kind = "Pick what the offer gives.";

  let value = 0;
  if (kind === "bonus_stamps") {
    const stamps = wholeNumber(get, "value");
    if (stamps === null || stamps < 1 || stamps > 5) fields.value = "Enter 1 to 5 bonus stamps.";
    else value = stamps;
  } else if (kind === "percent_off") {
    const percent = wholeNumber(get, "value");
    if (percent === null || percent < 5 || percent > 90) fields.value = "Enter a discount from 5 to 90 percent.";
    else value = percent;
  }

  const toInstant = (name: string): Date | null | undefined => {
    if (text(get, name) === "") return null;
    const parts = parseLocalDateTime(get(name));
    if (!parts) return undefined;
    return zonedTimeToUtc(timeZone, parts.year, parts.month, parts.day, parts.hour, parts.minute);
  };
  const startInput = toInstant("startsAt");
  if (startInput === undefined) fields.startsAt = "Enter a start date and time.";
  const startsAt = startInput ?? now;
  const endsAt = toInstant("endsAt");
  if (endsAt === undefined) {
    fields.endsAt = "Enter an end date and time, or leave it empty.";
  } else if (endsAt !== null && (endsAt.getTime() <= startsAt.getTime() || endsAt.getTime() <= now.getTime())) {
    fields.endsAt = "The end must be after the start, and in the future.";
  }

  const limit = wholeNumber(get, "limitPerCard");
  if (limit === null || limit < 1 || limit > 50) fields.limitPerCard = "Enter 1 to 50 uses per customer.";

  if (Object.keys(fields).length > 0 || !kind || endsAt === undefined || limit === null) return { ok: false, fields };
  return { ok: true, data: { title, description, kind, value, startsAt, endsAt, limitPerCard: limit } };
}
