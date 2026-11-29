import type { Reel } from "@/lib/db/schema";
import type { LibraryFilters } from "@/lib/services/analytics";
import { HOOK_TYPES, REEL_FORMATS, type HookType, type ReelFormat } from "@/types/domain";

export type LibrarySort = "new" | "top";

export type LibraryQuery = { filters: LibraryFilters; sort: LibrarySort; active: boolean };

type RawParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Reads the reel library's filters from the URL, ignoring anything that isn't a known value. */
export function parseLibraryQuery(params: RawParams): LibraryQuery {
  const format = one(params.format);
  const hookType = one(params.hook);
  const source = one(params.source);
  const topic = one(params.topic).slice(0, 80);
  const filters: LibraryFilters = {
    format: (REEL_FORMATS as readonly string[]).includes(format) ? (format as ReelFormat) : undefined,
    hookType: (HOOK_TYPES as readonly string[]).includes(hookType) ? (hookType as HookType) : undefined,
    topic: topic || undefined,
    source: source === "test" || source === "feed" ? source : undefined,
  };
  return {
    filters,
    sort: one(params.sort) === "top" ? "top" : "new",
    active: Boolean(filters.format || filters.hookType || filters.topic || filters.source),
  };
}

/** The first thing said in a reel, or the first line of its caption. */
export function reelLine(reel: Pick<Reel, "transcript" | "caption">): string {
  const source = (reel.transcript ?? reel.caption).replace(/#\w+/g, "").trim();
  const line = (source.split(/\n/)[0] ?? "").replace(/\s+/g, " ").trim();
  const sentence = (line.split(/(?<=[.?!])\s/)[0] ?? line).trim();
  return sentence || "Untitled reel";
}
