// Display formatting shared by server and client code.

/** 550 → "$5.50"; whole dollars drop the cents: 1200 → "$12". */
export function formatMoney(cents: number, options: { alwaysCents?: boolean } = {}): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const whole = dollars.toLocaleString("en-CA");
  const text = remainder === 0 && !options.alwaysCents ? `$${whole}` : `$${whole}.${String(remainder).padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/** 12840 → "12.8K". Small numbers are left alone. */
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs < 1000) return String(Math.round(value));
  if (abs < 1_000_000) return `${trimZero((value / 1000).toFixed(1))}K`;
  return `${trimZero((value / 1_000_000).toFixed(1))}M`;
}

/** Money for stat tiles: "$12.8K" above $10,000, exact below. */
export function formatMoneyCompact(cents: number): string {
  const dollars = cents / 100;
  if (Math.abs(dollars) >= 10_000) return `$${formatCompact(dollars)}`;
  return formatMoney(Math.round(dollars) * 100);
}

function trimZero(text: string): string {
  return text.endsWith(".0") ? text.slice(0, -2) : text;
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("en-CA");
}

/** 0.1234 → "12.3%". */
export function formatPercent(ratio: number, digits = 1): string {
  if (!Number.isFinite(ratio)) return "–";
  return `${trimZero((ratio * 100).toFixed(digits))}%`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString("en-CA")} ${count === 1 ? singular : plural}`;
}

/** "The Library Café" → "LC". */
export function monogram(name: string): string {
  const words = name
    .replace(/^the\s+/i, "")
    .split(/[\s&-]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toUpperCase() || "L";
}

export function lowerFirst(text: string): string {
  return text.length === 0 ? text : text[0].toLowerCase() + text.slice(1);
}

/** "Sam Okafor" → "Sam O." so staff screens don't show full names. */
export function shortName(name: string | null | undefined): string {
  if (!name) return "Member";
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Great-circle distance in metres. */
export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(h))));
}
