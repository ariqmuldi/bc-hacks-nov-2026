import { truncate } from "@/lib/utils";
import { AXIS_KEYS, type AxisKey, type Script, type VariantAxes } from "@/types/domain";

// The axes a test can vary, the options on each, and how a set of variants is
// chosen. Safe to import from client components.

export type AxisContext = {
  /** Ids of scripted hooks that have footage. */
  hookIds: string[];
  hasBroll: boolean;
  headlineCount: number;
  hasTrendingAudio: boolean;
};

export function axisOptions(axis: AxisKey, context: AxisContext): string[] {
  switch (axis) {
    case "hook":
      return [
        ...context.hookIds.map((id) => `script:${id}`),
        ...(context.hasBroll ? ["cold_open"] : []),
        "text_only",
      ];
    case "style":
      return ["jump_cuts", "punch_in", "clean"];
    case "captions":
      return ["word", "line", "none"];
    case "length":
      return ["full", "tight"];
    case "overlay":
      return [
        ...Array.from({ length: Math.min(3, context.headlineCount) }, (_unused, index) => `headline:${index}`),
        "none",
      ];
    case "audio":
      return context.hasTrendingAudio ? ["original", "trending"] : ["original"];
    case "copy":
      return ["short_a", "long_a", "short_b"];
  }
}

const FIXED_LABELS: Record<string, { long: string; short: string }> = {
  cold_open: { long: "Cold open on the best B-roll shot", short: "Cold open" },
  text_only: { long: "Text-only opener", short: "Text opener" },
  jump_cuts: { long: "Fast jump cuts", short: "Jump cuts" },
  punch_in: { long: "Zoom punch-ins", short: "Punch-ins" },
  clean: { long: "Slow and clean", short: "Slow and clean" },
  word: { long: "Word-by-word captions", short: "Word captions" },
  line: { long: "Line-by-line captions", short: "Line captions" },
  full: { long: "Full cut", short: "Full cut" },
  tight: { long: "Tight cut under 20 seconds", short: "Tight cut" },
  original: { long: "Original audio only", short: "Original audio" },
  trending: { long: "Trending track at low volume", short: "Trending audio" },
  short_a: { long: "Short caption, first cover frame", short: "Short caption" },
  long_a: { long: "Long caption, first cover frame", short: "Long caption" },
  short_b: { long: "Short caption, second cover frame", short: "Cover B" },
};

/** A readable name for an axis value. `short` is for badges and variant labels. */
export function axisValueLabel(
  axis: AxisKey,
  value: string,
  script?: Script | null,
  form: "long" | "short" = "long",
): string {
  if (axis === "hook" && value.startsWith("script:")) {
    const index = script?.hooks.findIndex((hook) => `script:${hook.id}` === value) ?? -1;
    const name = index >= 0 ? `Hook ${index + 1}` : "Scripted hook";
    const text = index >= 0 ? script?.hooks[index].text : null;
    return form === "short" || !text ? name : `${name}: "${truncate(text, 60)}"`;
  }
  if (axis === "overlay" && value.startsWith("headline:")) {
    const index = Number(value.split(":")[1]);
    const text = script?.headlines[index];
    return form === "short" || !text ? `Headline ${index + 1}` : `Headline ${index + 1}: "${truncate(text, 48)}"`;
  }
  if (axis === "captions" && value === "none") return form === "short" ? "No captions" : "No captions";
  if (axis === "overlay" && value === "none") return "No headline";
  return FIXED_LABELS[value]?.[form] ?? value;
}

export type MatrixEntry = {
  axes: VariantAxes;
  /** The one axis this variant changes against the baseline. Null for the baseline and for combinations. */
  changedAxis: AxisKey | null;
  label: string;
};

// After the hook, the order in which single changes are added to a test.
const PRIORITY: Array<[AxisKey, string]> = [
  ["length", "tight"],
  ["style", "punch_in"],
  ["captions", "line"],
  ["overlay", "headline:1"],
  ["audio", "trending"],
  ["style", "clean"],
  ["copy", "long_a"],
  ["captions", "none"],
  ["overlay", "headline:2"],
  ["copy", "short_b"],
  ["overlay", "none"],
];

const COMBO_PARTNERS: Array<[AxisKey, string]> = [
  ["length", "tight"],
  ["style", "punch_in"],
  ["captions", "line"],
];

/**
 * Chooses the variants for a test. One baseline, then variants that each
 * change exactly one thing against it, so the result says why the winner won.
 * Hooks come first because they move results the most. Locked axes never vary.
 */
export function buildVariantMatrix(
  context: AxisContext,
  count: number,
  locked: Partial<VariantAxes>,
  script?: Script | null,
): MatrixEntry[] {
  const options = Object.fromEntries(AXIS_KEYS.map((axis) => [axis, axisOptions(axis, context)])) as Record<
    AxisKey,
    string[]
  >;
  const base = (axis: AxisKey): string => {
    const pinned = locked[axis];
    return pinned && options[axis].includes(pinned) ? pinned : options[axis][0];
  };
  const baseline = Object.fromEntries(AXIS_KEYS.map((axis) => [axis, base(axis)])) as VariantAxes;
  const isLocked = (axis: AxisKey) => Boolean(locked[axis] && options[axis].includes(locked[axis] as string));

  const entries: MatrixEntry[] = [{ axes: baseline, changedAxis: null, label: "Baseline" }];
  const seen = new Set([JSON.stringify(baseline)]);
  const add = (axes: VariantAxes, changedAxis: AxisKey | null, label: string) => {
    const key = JSON.stringify(axes);
    if (entries.length >= count || seen.has(key)) return;
    seen.add(key);
    entries.push({ axes, changedAxis, label });
  };

  const singles: Array<[AxisKey, string]> = [];
  if (!isLocked("hook")) {
    for (const value of options.hook) if (value !== baseline.hook) singles.push(["hook", value]);
  }
  for (const [axis, value] of PRIORITY) {
    if (!isLocked(axis) && options[axis].includes(value) && baseline[axis] !== value) singles.push([axis, value]);
  }
  for (const [axis, value] of singles) {
    add({ ...baseline, [axis]: value }, axis, axisValueLabel(axis, value, script, "short"));
  }

  // More variants were asked for than there are single changes: pair the other
  // hooks with the next most likely wins.
  if (entries.length < count && !isLocked("hook")) {
    for (const [axis, value] of COMBO_PARTNERS) {
      if (isLocked(axis) || !options[axis].includes(value)) continue;
      for (const hook of options.hook) {
        if (hook === baseline.hook) continue;
        add(
          { ...baseline, hook, [axis]: value },
          null,
          `${axisValueLabel("hook", hook, script, "short")} + ${axisValueLabel(axis, value, script, "short").toLowerCase()}`,
        );
      }
    }
  }
  return entries;
}

/** The axes on which two variants differ. */
export function differingAxes(a: VariantAxes, b: VariantAxes): AxisKey[] {
  return AXIS_KEYS.filter((axis) => a[axis] !== b[axis]);
}
