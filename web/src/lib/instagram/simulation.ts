import { clamp } from "@/lib/utils";
import type { HookType, MetricTotals, VariantAxes } from "@/types/domain";

// Everything random in the simulator comes from here, seeded by ids, so the
// same reel always reports the same numbers and a creator's results stay
// consistent from one test to the next.

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A small deterministic random number generator (mulberry32). */
export function rng(seed: string): () => number {
  let state = hashString(seed) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A roughly normal value with mean 0 and standard deviation 1. */
export function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-9);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length) % items.length];
}

// ---------------------------------------------------------------------------
// What this simulated audience responds to
// ---------------------------------------------------------------------------

/** Effects are on a log scale: +0.2 is about 22% more views. */
const HOOK_EFFECTS: Record<HookType | "cold_open" | "text_only", number> = {
  question: 0.22,
  contrarian: 0.16,
  number: 0.1,
  bold_claim: 0.06,
  story: 0.02,
  how_to: -0.04,
  cold_open: 0.12,
  text_only: -0.08,
};

const AXIS_EFFECTS: Record<string, Record<string, number>> = {
  style: { jump_cuts: 0, punch_in: 0.1, clean: -0.08 },
  captions: { word: 0, line: -0.05, none: -0.22 },
  length: { full: 0, tight: 0.14 },
  overlay: { "headline:0": 0, "headline:1": 0.05, "headline:2": -0.03, none: -0.06 },
  audio: { original: 0, trending: 0.07 },
  copy: { short_a: 0, long_a: -0.02, short_b: 0.03 },
};

/** Each simulated audience leans a little differently, so creators don't all get the same answer. */
function lean(creatorId: string, key: string, spread: number): number {
  return (rng(`${creatorId}:lean:${key}`)() - 0.5) * 2 * spread;
}

export function hookEffect(creatorId: string, hook: string, hookType: HookType | null): number {
  const key = hook.startsWith("script:") ? (hookType ?? "bold_claim") : hook;
  const base = HOOK_EFFECTS[key as keyof typeof HOOK_EFFECTS] ?? 0;
  return base + lean(creatorId, `hook:${key}`, 0.1);
}

/** How much better or worse than baseline a variant does, and how much of that is the hook. */
export function variantQuality(
  creatorId: string,
  seed: string,
  axes: VariantAxes,
  hookType: HookType | null,
): { quality: number; hook: number } {
  const hook = hookEffect(creatorId, axes.hook, hookType);
  let quality = hook;
  for (const [axis, effects] of Object.entries(AXIS_EFFECTS)) {
    const value = axes[axis as keyof VariantAxes];
    quality += (effects[value] ?? 0) + lean(creatorId, `${axis}:${value}`, 0.04);
  }
  quality += gaussian(rng(`${seed}:noise`)) * 0.09;
  return { quality, hook };
}

/** Share of a reel's 48-hour views it has collected after `hours`. */
function growth(hours: number): number {
  const curve = (h: number) => 1 - Math.exp(-h / 10);
  return curve(Math.max(0, hours)) / curve(48);
}

export function simulateMetrics(input: {
  creatorId: string;
  seed: string;
  hours: number;
  axes: VariantAxes;
  hookType: HookType | null;
  durationSec: number;
  baselineViews: number;
}): MetricTotals {
  const { quality, hook } = variantQuality(input.creatorId, input.seed, input.axes, input.hookType);
  const random = rng(`${input.seed}:metrics`);
  const wobble = rng(`${input.seed}:h${input.hours}`);

  // Trial reels only reach non-followers, so they run well under a normal post.
  const baseline = Math.max(400, input.baselineViews || 1500) * 0.42;
  const finalViews = baseline * Math.exp(quality);
  const views = Math.max(0, Math.round(finalViews * growth(input.hours) * (0.985 + wobble() * 0.03)));

  const skipRate = clamp(0.46 - hook * 0.9 - (quality - hook) * 0.15 + gaussian(random) * 0.025, 0.12, 0.78);
  const retention = clamp(
    0.5 + quality * 0.45 - (input.durationSec > 25 ? 0.07 : 0) + gaussian(random) * 0.03,
    0.2,
    0.95,
  );
  const likeRate = clamp(0.045 + quality * 0.02 + gaussian(random) * 0.004, 0.01, 0.2);
  const shareRate = clamp(0.009 + quality * 0.006 + gaussian(random) * 0.0008, 0.001, 0.08);
  const saveRate = clamp(0.012 + quality * 0.008 + gaussian(random) * 0.0012, 0.002, 0.1);
  const commentRate = clamp(0.004 + quality * 0.002 + gaussian(random) * 0.0005, 0.0005, 0.03);

  return {
    views,
    reach: Math.round(views * (0.78 + random() * 0.1)),
    likes: Math.round(views * likeRate),
    comments: Math.round(views * commentRate),
    shares: Math.round(views * shareRate),
    saves: Math.round(views * saveRate),
    skipRate: Number(skipRate.toFixed(3)),
    watchTimeSec: Number((input.durationSec * retention).toFixed(1)),
  };
}
