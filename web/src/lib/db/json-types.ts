// Shapes of the JSON columns in schema.ts. Keep this file free of app imports
// (no "@/..." aliases) because drizzle-kit bundles it together with the schema.

export const CATEGORIES = [
  "coffee",
  "bubble_tea",
  "bakery",
  "restaurant",
  "dessert",
  "barber",
  "salon",
  "fitness",
  "retail",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const STAMP_ICONS = [
  "cup",
  "star",
  "heart",
  "leaf",
  "scissors",
  "paw",
  "bolt",
  "donut",
  "bowl",
  "dumbbell",
] as const;
export type StampIcon = (typeof STAMP_ICONS)[number];

/** Opening hours for one weekday. Times are 24-hour local time ("07:00"). */
export type DayHours = { opens: string | null; closes: string | null };
/** Seven entries, index 0 = Sunday. */
export type BusinessHours = DayHours[];

export type CardDesign = {
  backgroundColor: string;
  foregroundColor: string;
  labelColor: string;
  accentColor: string;
  stampIcon: StampIcon;
  /** 1–3 character monogram drawn when there is no logo image. */
  logoText: string;
  /** PNG/JPEG/SVG data URL uploaded by the business, or null. */
  logoDataUrl: string | null;
  /** Optional banner image data URL shown behind the stamps. */
  heroDataUrl: string | null;
  /** Shown as the card title, e.g. "Coffee card". */
  programName: string;
  /** One-line pitch, e.g. "Buy 9, get your 10th coffee free". */
  rewardLine: string;
};

export type BusinessSettings = {
  /** Max marketing messages per customer per week (AUTO-19). */
  marketingCapPerWeek: number;
  /** Local hour (0–23) when quiet hours start (AUTO-20). */
  quietHoursStart: number;
  /** Local hour (0–23) when quiet hours end. */
  quietHoursEnd: number;
  /** Share of each campaign audience held back to measure lift (AUTO-17). */
  holdoutPercent: number;
  /** Days after a message during which a visit counts as a conversion. */
  conversionWindowDays: number;
  /** Auto-pause a campaign when this share of recipients removes the card within 48 h (AUTO-24). */
  removalPausePercent: number;
  /** Small "Powered by Loop" line on the back of the card. */
  showPoweredBy: boolean;
};

export const OFFER_KINDS = ["double_stamps", "bonus_stamps", "free_item", "percent_off", "bogo"] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];

/** Offer attached by a campaign to each recipient (AUTO-10). */
export type OfferTemplate = {
  kind: OfferKind;
  title: string;
  description: string;
  /** Bonus stamps for `bonus_stamps`, percent for `percent_off`; unused otherwise. */
  value: number;
  /** How many days the recipient has to use it. */
  validDays: number;
};

export const SEGMENTS = [
  "all",
  "new",
  "regular",
  "vip",
  "at_risk",
  "lapsed",
  "close_to_reward",
  "reward_waiting",
  "removed",
] as const;
export type Segment = (typeof SEGMENTS)[number];

export type CampaignTrigger =
  | { type: "joined" }
  | { type: "stamps_from_reward"; remaining: number }
  | { type: "reward_earned" }
  | { type: "reward_expiring"; daysBefore: number }
  | { type: "at_risk" }
  | { type: "lapsed"; days: number }
  | { type: "visit_milestone"; visits: number }
  | { type: "birthday" }
  | { type: "time_window"; weekdays: number[]; startHour: number; endHour: number }
  | { type: "became_vip" }
  | { type: "manual" }
  /**
   * The Loop app watches these spots and asks the server when a member walks into one.
   * The server never learns where anyone is; it only hears which promotion fired.
   */
  | { type: "nearby"; spots: NearbySpot[]; activeHours: WeeklyWindow | null };

/** A circle on the map, picked by the business, that sets off a nearby promotion. */
export type NearbySpot = {
  id: string;
  /** Optional name shown to the owner, e.g. "The Commons". */
  label: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

/** Days (0 = Sunday) and whole hours, in the business's time zone. End hour 24 means midnight. */
export type WeeklyWindow = { weekdays: number[]; startHour: number; endHour: number };

export type CampaignAudience = {
  segment: Segment;
};

export type CampaignVariant = {
  id: string;
  /** Message text; may contain {placeholders}. */
  body: string;
  /** Relative share of the audience that gets this variant. */
  weight: number;
};

export type MessageDelivery = {
  appleWallet?: "pushed" | "no_devices" | "not_configured" | "failed";
  googleWallet?: "updated" | "no_object" | "not_configured" | "failed";
  appPush?: "pushed" | "no_devices" | "not_configured" | "failed";
};

export type EventMeta = {
  baseStamps?: number;
  bonusStamps?: number;
  offerTitle?: string;
  quantity?: number;
  proof?: "code" | "sun" | "static" | "staff" | "app";
  rewardTitle?: string;
  valueCents?: number;
  note?: string;
  /** On a referral_bonus event: whether this card was the invited friend or the inviter. */
  referralRole?: "friend" | "referrer";
  referralId?: string;
};
