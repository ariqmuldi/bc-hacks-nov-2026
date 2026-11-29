// Mirrors `cleanHandle` in the competitors service, which is server-only. Used
// in the browser for instant feedback; the server action checks again.

/** Turns "@Name", a profile URL or a bare username into a lowercase handle, or null if it can't be one. */
export function normalizeHandle(input: string): string | null {
  const handle = input
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?].*$/, "")
    .toLowerCase();
  return /^[a-z0-9._]{2,30}$/.test(handle) ? handle : null;
}

export const MIN_ACCOUNTS = 3;
export const MAX_ACCOUNTS = 10;
