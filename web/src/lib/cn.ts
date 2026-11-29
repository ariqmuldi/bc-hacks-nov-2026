import { extendTailwindMerge } from "tailwind-merge";

/*
 * tailwind-merge only knows Tailwind's default theme. These are the custom tokens from the
 * `@theme` block in `src/app/globals.css`; keep the lists in sync when you add one there.
 * Without them, `shadow-card` would be read as a shadow color and `animate-pop` wouldn't be
 * recognized at all, so neither would be replaced by a later override.
 */
const COLORS = [
  "canvas",
  "surface",
  "sunken",
  "ink",
  "ink-2",
  "muted",
  "faint",
  "line",
  "line-strong",
  "brand",
  "brand-strong",
  "brand-soft",
  "brand-ink",
  "good",
  "good-soft",
  "warn",
  "warn-soft",
  "bad",
  "bad-soft",
  "info",
  "info-soft",
  "series-1",
  "series-2",
  "series-3",
  "series-muted",
  "chart-grid",
  "chart-axis",
  "chart-ink",
];
const SHADOWS = ["card", "pop", "pass"];
const ANIMATIONS = ["pop", "rise", "fade", "ring", "sweep", "drop"];

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: COLORS,
      shadow: SHADOWS,
      animate: ANIMATIONS,
    },
  },
});

/**
 * Joins class names, skipping falsy values, and resolves Tailwind conflicts so the last
 * class wins: `cn("bg-surface", "bg-sunken")` is `"bg-sunken"`. That lets a caller's
 * `className` override a component's defaults.
 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return twMerge(parts.filter(Boolean).join(" "));
}
