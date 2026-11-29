// Sensible defaults so a business can go live in minutes (design principle 5).
import type {
  BusinessHours,
  BusinessSettings,
  CardDesign,
  Category,
  OfferKind,
  StampIcon,
} from "@/lib/db/json-types";
import { monogram } from "@/lib/format";

/** Platform ceiling on marketing messages per customer per week (AUTO-19). */
export const PLATFORM_MAX_MARKETING_PER_WEEK = 3;

export const DEFAULT_SETTINGS: BusinessSettings = {
  marketingCapPerWeek: 2,
  quietHoursStart: 21,
  quietHoursEnd: 9,
  holdoutPercent: 10,
  conversionWindowDays: 7,
  removalPausePercent: 2,
  showPoweredBy: true,
};

export const DEFAULT_HOURS: BusinessHours = [
  { opens: "09:00", closes: "16:00" },
  { opens: "07:30", closes: "18:00" },
  { opens: "07:30", closes: "18:00" },
  { opens: "07:30", closes: "18:00" },
  { opens: "07:30", closes: "18:00" },
  { opens: "07:30", closes: "18:00" },
  { opens: "09:00", closes: "16:00" },
];

export type CategoryInfo = {
  label: string;
  stampIcon: StampIcon;
  /** Starting point for the program, shown as a template in onboarding. */
  program: {
    name: string;
    stampsRequired: number;
    rewardTitle: string;
    rewardValueCents: number;
    rewardCostCents: number;
    avgOrderValueCents: number;
  };
  palette: { backgroundColor: string; foregroundColor: string; labelColor: string; accentColor: string };
};

export const CATEGORY_INFO: Record<Category, CategoryInfo> = {
  coffee: {
    label: "Coffee",
    stampIcon: "cup",
    program: {
      name: "Coffee card",
      stampsRequired: 10,
      rewardTitle: "Free coffee",
      rewardValueCents: 550,
      rewardCostCents: 120,
      avgOrderValueCents: 675,
    },
    palette: { backgroundColor: "#1F3A2E", foregroundColor: "#FFFFFF", labelColor: "#B9D1C4", accentColor: "#E8B04A" },
  },
  bubble_tea: {
    label: "Bubble tea",
    stampIcon: "cup",
    program: {
      name: "Tea card",
      stampsRequired: 8,
      rewardTitle: "Free bubble tea",
      rewardValueCents: 700,
      rewardCostCents: 160,
      avgOrderValueCents: 780,
    },
    palette: { backgroundColor: "#3B2A63", foregroundColor: "#FFFFFF", labelColor: "#CBBEEA", accentColor: "#FFB3D1" },
  },
  bakery: {
    label: "Bakery",
    stampIcon: "donut",
    program: {
      name: "Bakery card",
      stampsRequired: 8,
      rewardTitle: "Free pastry",
      rewardValueCents: 475,
      rewardCostCents: 130,
      avgOrderValueCents: 920,
    },
    palette: { backgroundColor: "#F3E3C8", foregroundColor: "#3A2415", labelColor: "#8A6A4D", accentColor: "#C8553D" },
  },
  restaurant: {
    label: "Food",
    stampIcon: "bowl",
    program: {
      name: "Lunch card",
      stampsRequired: 8,
      rewardTitle: "Free lunch bowl",
      rewardValueCents: 1400,
      rewardCostCents: 420,
      avgOrderValueCents: 1550,
    },
    palette: { backgroundColor: "#B5341C", foregroundColor: "#FFFFFF", labelColor: "#F6C7BC", accentColor: "#FFD166" },
  },
  dessert: {
    label: "Dessert",
    stampIcon: "heart",
    program: {
      name: "Sweet card",
      stampsRequired: 6,
      rewardTitle: "Free scoop",
      rewardValueCents: 500,
      rewardCostCents: 110,
      avgOrderValueCents: 850,
    },
    palette: { backgroundColor: "#FFD9E4", foregroundColor: "#4A1730", labelColor: "#9C4F6E", accentColor: "#E0457B" },
  },
  barber: {
    label: "Barber",
    stampIcon: "scissors",
    program: {
      name: "Cut card",
      stampsRequired: 6,
      rewardTitle: "Free haircut",
      rewardValueCents: 3500,
      rewardCostCents: 1200,
      avgOrderValueCents: 3800,
    },
    palette: { backgroundColor: "#16181D", foregroundColor: "#FFFFFF", labelColor: "#9BA1AD", accentColor: "#D4A24C" },
  },
  salon: {
    label: "Salon",
    stampIcon: "star",
    program: {
      name: "Salon card",
      stampsRequired: 5,
      rewardTitle: "Free blow-dry",
      rewardValueCents: 4500,
      rewardCostCents: 1500,
      avgOrderValueCents: 7200,
    },
    palette: { backgroundColor: "#2B2540", foregroundColor: "#FFFFFF", labelColor: "#B8AFD6", accentColor: "#F2A7C3" },
  },
  fitness: {
    label: "Fitness",
    stampIcon: "dumbbell",
    program: {
      name: "Class card",
      stampsRequired: 10,
      rewardTitle: "Free class",
      rewardValueCents: 2200,
      rewardCostCents: 400,
      avgOrderValueCents: 2200,
    },
    palette: { backgroundColor: "#0B2545", foregroundColor: "#FFFFFF", labelColor: "#9DB4D6", accentColor: "#35E0A1" },
  },
  retail: {
    label: "Shop",
    stampIcon: "star",
    program: {
      name: "Rewards card",
      stampsRequired: 8,
      rewardTitle: "$10 off",
      rewardValueCents: 1000,
      rewardCostCents: 1000,
      avgOrderValueCents: 3200,
    },
    palette: { backgroundColor: "#22333B", foregroundColor: "#FFFFFF", labelColor: "#A9BCC4", accentColor: "#F2C14E" },
  },
  other: {
    label: "Other",
    stampIcon: "star",
    program: {
      name: "Rewards card",
      stampsRequired: 10,
      rewardTitle: "Free reward",
      rewardValueCents: 800,
      rewardCostCents: 250,
      avgOrderValueCents: 1200,
    },
    palette: { backgroundColor: "#1D2433", foregroundColor: "#FFFFFF", labelColor: "#A7B0C2", accentColor: "#FF7A45" },
  },
};

/** "Buy 9, get your 10th coffee free" style pitch built from the program. */
export function defaultRewardLine(stampsRequired: number, rewardTitle: string): string {
  const reward = rewardTitle.trim();
  const lower = reward.toLowerCase();
  if (lower.startsWith("free ")) {
    return `Collect ${stampsRequired} stamps, get a ${lower}`;
  }
  return `Collect ${stampsRequired} stamps, get ${reward}`;
}

type RewardRules = { stampsRequired: number; rewardTitle: string };

/**
 * What a program save means for the card's reward line:
 * - `unchanged`: the reward rules didn't change, or the line already reads right;
 * - `follows`: the line is still the generated default, so it moves to `suggested` on its own;
 * - `stale`: the owner wrote a custom line that may now contradict the rules. `suggested`
 *   is the generated line for the new rules, offered in the review step.
 */
export function rewardLineAfterProgramChange(
  rewardLine: string,
  saved: RewardRules,
  next: RewardRules,
): { kind: "unchanged" } | { kind: "follows" | "stale"; suggested: string } {
  const rulesChanged = saved.stampsRequired !== next.stampsRequired || saved.rewardTitle !== next.rewardTitle;
  const suggested = defaultRewardLine(next.stampsRequired, next.rewardTitle);
  if (!rulesChanged || rewardLine === suggested) return { kind: "unchanged" };
  const isCustom = rewardLine !== defaultRewardLine(saved.stampsRequired, saved.rewardTitle);
  return { kind: isCustom ? "stale" : "follows", suggested };
}

export function defaultDesign(name: string, category: Category): CardDesign {
  const info = CATEGORY_INFO[category];
  return {
    ...info.palette,
    stampIcon: info.stampIcon,
    logoText: monogram(name),
    logoDataUrl: null,
    heroDataUrl: null,
    programName: info.program.name,
    rewardLine: defaultRewardLine(info.program.stampsRequired, info.program.rewardTitle),
  };
}

export function defaultTerms(stampsRequired: number, rewardTitle: string, rewardExpiryDays: number | null): string {
  const expiry =
    rewardExpiryDays === null
      ? "Rewards don't expire."
      : `Rewards expire ${rewardExpiryDays} days after they're earned.`;
  return `One stamp per visit with any purchase. Collect ${stampsRequired} stamps for a ${rewardTitle.toLowerCase()}. ${expiry} Stamps and rewards have no cash value.`;
}

export const OFFER_KIND_LABELS: Record<OfferKind, string> = {
  double_stamps: "Double stamps",
  bonus_stamps: "Bonus stamps",
  free_item: "Free item",
  percent_off: "Percent off",
  bogo: "Buy one, get one",
};

/** Offers that change the stamp count by themselves; the rest are perks staff hand over. */
export function offerChangesStamps(kind: OfferKind): boolean {
  return kind === "double_stamps" || kind === "bonus_stamps";
}

// --- Color helpers -------------------------------------------------------------

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const value = isHexColor(hex) ? hex.slice(1) : "000000";
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

/** WCAG contrast ratio between two colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white, whichever reads better on the given background. */
export function readableOn(background: string): string {
  return contrastRatio(background, "#FFFFFF") >= contrastRatio(background, "#14151A") ? "#FFFFFF" : "#14151A";
}

/** Mixes two hex colors; amount 0 gives `a`, 1 gives `b`. */
export function mixColors(a: string, b: string, amount: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const mix = (x: number, y: number) => Math.round(x + (y - x) * amount);
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(ca.r, cb.r))}${toHex(mix(ca.g, cb.g))}${toHex(mix(ca.b, cb.b))}`.toUpperCase();
}

export type DesignWarning = { field: string; message: string };

export const COLOR_KEYS = ["backgroundColor", "foregroundColor", "labelColor", "accentColor"] as const;
export const INVALID_COLOR_MESSAGE = "Enter a color like #1F3A2E";

/** Why a design can't be published, or null when it can. */
export function publishBlocker(design: CardDesign): string | null {
  if (COLOR_KEYS.some((key) => !isHexColor(design[key]))) return "Fix the invalid color in Custom colors to publish.";
  const unreadable = designWarnings(design).some(
    (warning) => warning.field === "foregroundColor" || warning.field === "labelColor",
  );
  return unreadable ? "Fix the color contrast warnings to publish." : null;
}

/** Readability checks for the card designer (DES-06). */
export function designWarnings(design: CardDesign): DesignWarning[] {
  const warnings: DesignWarning[] = [];
  if (contrastRatio(design.backgroundColor, design.foregroundColor) < 4.5) {
    warnings.push({ field: "foregroundColor", message: "Text is hard to read on this background. Pick a lighter or darker text color." });
  }
  if (contrastRatio(design.backgroundColor, design.labelColor) < 3) {
    warnings.push({ field: "labelColor", message: "Labels are too faint against the background." });
  }
  if (contrastRatio(design.backgroundColor, design.accentColor) < 2) {
    warnings.push({ field: "accentColor", message: "Filled stamps will barely show. Pick an accent that stands out from the background." });
  }
  if (design.programName.length > 24) {
    warnings.push({ field: "programName", message: "Card title will be cut off in Wallet. Keep it under 25 characters." });
  }
  if (design.rewardLine.length > 44) {
    warnings.push({ field: "rewardLine", message: "Reward line will be cut off on smaller phones. Keep it under 45 characters." });
  }
  if (design.logoText.length > 3) {
    warnings.push({ field: "logoText", message: "Use at most 3 characters for the monogram." });
  }
  return warnings;
}
