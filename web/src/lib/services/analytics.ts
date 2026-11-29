import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { creators, ideas, projects, reels, tests, type Project, type Reel } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { dayKey, truncate } from "@/lib/utils";
import { HOOK_TYPE_LABELS, type HookType, type ReelFormat } from "@/types/domain";
import { createProject } from "./projects";
import { testView, type TestRow } from "./tests";

export type LibraryReel = Reel & {
  /** This reel's views divided by the creator's median. A 2x reel stands out at a glance. */
  multiple: number;
  fromTest: boolean;
};

export type LibraryFilters = {
  format?: ReelFormat;
  topic?: string;
  hookType?: HookType;
  source?: "test" | "feed";
};

export type Library = {
  reels: LibraryReel[];
  total: number;
  median: number;
  topics: string[];
};

/** Every reel on the account, trial and main feed, scored against the creator's own median. */
export async function reelLibrary(creatorId: string, filters: LibraryFilters = {}): Promise<Library> {
  const [creator] = await db.select({ medianViews: creators.medianViews }).from(creators).where(eq(creators.id, creatorId));
  const all = await db.select().from(reels).where(eq(reels.creatorId, creatorId)).orderBy(desc(reels.postedAt));
  const base = Math.max(1, creator?.medianViews ?? 0);
  const topics = [...new Set(all.map((reel) => reel.topic).filter((topic): topic is string => Boolean(topic)))].sort();
  const filtered = all.filter(
    (reel) =>
      (!filters.format || reel.format === filters.format) &&
      (!filters.topic || reel.topic === filters.topic) &&
      (!filters.hookType || reel.hookType === filters.hookType) &&
      (!filters.source || (filters.source === "test" ? Boolean(reel.variantId) : !reel.variantId)),
  );
  return {
    reels: filtered.map((reel) => ({ ...reel, multiple: reel.views / base, fromTest: Boolean(reel.variantId) })),
    total: all.length,
    median: creator?.medianViews ?? 0,
    topics,
  };
}

/** Reels at 2x the median or better that haven't been followed up yet. */
export async function repeatCandidates(creatorId: string, limit = 6): Promise<LibraryReel[]> {
  const library = await reelLibrary(creatorId);
  const used = await db
    .select({ reelId: ideas.sourceReelId })
    .from(ideas)
    .where(and(eq(ideas.creatorId, creatorId), isNotNull(ideas.sourceReelId)));
  const taken = new Set(used.map((row) => row.reelId));
  return library.reels
    .filter((reel) => !reel.isTrial && reel.multiple >= 2 && !taken.has(reel.id))
    .sort((a, b) => b.multiple - a.multiple)
    .slice(0, limit);
}

function firstLine(reel: Reel): string {
  const line = (reel.transcript ?? reel.caption).replace(/#\w+/g, "").trim().split(/\n/)[0] ?? "";
  const text = line.replace(/\s+/g, " ").trim();
  return (text.split(/(?<=[.?!])\s/)[0] ?? text).trim();
}

/** "Make a sequel" or "remake with a new hook": starts a project from a reel that did well. */
export async function startRepeat(creatorId: string, reelId: string, mode: "sequel" | "remake"): Promise<Project | null> {
  const [reel] = await db.select().from(reels).where(and(eq(reels.id, reelId), eq(reels.creatorId, creatorId)));
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!reel || !creator) return null;
  const line = firstLine(reel).replace(/\s*\(part \d+\)/i, "");
  const multiple = (reel.views / Math.max(1, creator.medianViews)).toFixed(1);
  const ideaId = newId("idea");
  const title = mode === "sequel" ? `Part two: ${truncate(line, 70)}` : `Remake: ${truncate(line, 72)}`;
  const angle =
    mode === "sequel"
      ? `Your reel "${truncate(line, 80)}" ran at ${multiple}x your median. Pick up where it ended: the next step, the follow-up question, or what changed since.`
      : `Your reel "${truncate(line, 80)}" ran at ${multiple}x your median. Keep the same point and the same payoff, and open it a different way.`;
  await db.insert(ideas).values({
    id: ideaId,
    creatorId,
    batchDate: dayKey(new Date()),
    kind: mode,
    title,
    angle,
    why: `It already worked once on your own account, at ${multiple}x your median views.`,
    topic: reel.topic ?? "",
    format: reel.format ?? "talking_head",
    hooks: mode === "remake" ? [] : [`Remember when I said: ${line.replace(/[.?!]+$/, "")}? Here's part two.`],
    sourceReelId: reel.id,
    status: "started",
  });
  return createProject({
    creatorId,
    ideaId,
    title,
    angle,
    topic: reel.topic ?? "",
    format: reel.format ?? "talking_head",
    variantCount: creator.settings.defaultVariantCount,
  });
}

// ---------------------------------------------------------------------------
// What's working: plain rules drawn from test history
// ---------------------------------------------------------------------------

export type Finding = {
  key: string;
  statement: string;
  wins: number;
  total: number;
  /** The tests behind the finding. `agrees` is false for the ones that went the other way. */
  evidence: Array<{ projectId: string; title: string; agrees: boolean }>;
};

type Comparison = { key: string; yes: string; no: string };

// Each entry compares one change against the baseline it was tested on.
const COMPARISONS: Record<string, Comparison> = {
  "length:tight": { key: "length", yes: "Cuts under 20 seconds beat the full cut", no: "The full cut beat the cut under 20 seconds" },
  "style:punch_in": { key: "punch", yes: "Zoom punch-ins beat plain jump cuts", no: "Plain jump cuts beat zoom punch-ins" },
  "style:clean": { key: "clean", yes: "Slow and clean beat fast jump cuts", no: "Fast jump cuts beat slow and clean" },
  "captions:line": { key: "line", yes: "Line-by-line captions beat word-by-word", no: "Word-by-word captions beat line-by-line" },
  "captions:none": { key: "nocap", yes: "No captions beat word-by-word captions", no: "Word-by-word captions beat no captions" },
  "audio:trending": { key: "audio", yes: "A trending track beat original audio", no: "Original audio beat a trending track" },
  "copy:long_a": { key: "copy", yes: "Long captions beat short ones", no: "Short captions beat long ones" },
  "hook:cold_open": { key: "cold", yes: "A cold open on B-roll beat a spoken hook", no: "A spoken hook beat a cold open on B-roll" },
  "hook:text_only": { key: "text", yes: "A text-only opener beat a spoken hook", no: "A spoken hook beat a text-only opener" },
};

type Tally = { yes: number; no: number; evidence: Array<{ projectId: string; title: string; won: boolean }> };

function hookTypeOfRow(row: TestRow, project: Project): HookType | null {
  if (!row.variant.axes.hook.startsWith("script:")) return null;
  return project.script?.hooks.find((hook) => `script:${hook.id}` === row.variant.axes.hook)?.type ?? null;
}

/** Short written findings from finished tests, strongest first. They update as new tests finish. */
export async function findings(creatorId: string): Promise<Finding[]> {
  const finished = await db
    .select({ project: projects })
    .from(tests)
    .innerJoin(projects, eq(projects.id, tests.projectId))
    .where(and(eq(tests.creatorId, creatorId), inArray(tests.status, ["decided", "pushed"]), eq(projects.kind, "filmed")))
    .orderBy(desc(tests.createdAt))
    .limit(60);

  const tallies = new Map<string, Tally>();
  const tally = (key: string): Tally => {
    let entry = tallies.get(key);
    if (!entry) {
      entry = { yes: 0, no: 0, evidence: [] };
      tallies.set(key, entry);
    }
    return entry;
  };

  for (const { project } of finished) {
    const view = await testView(project);
    if (!view) continue;
    const baseline = view.rows.find((row) => row.variant.ordinal === 1 && row.latest);
    if (!baseline) continue;

    for (const row of view.rows) {
      const axis = row.variant.changedAxis;
      if (!axis || !row.latest) continue;
      const id = `${axis}:${row.variant.axes[axis as keyof typeof row.variant.axes]}`;
      if (!COMPARISONS[id]) continue;
      const won = row.value > baseline.value;
      const entry = tally(id);
      if (won) entry.yes += 1;
      else entry.no += 1;
      entry.evidence.push({ projectId: project.id, title: project.title, won });
    }

    // Hook types against each other: one comparison per pair of types per test,
    // using the best scripted hook of each type.
    const bestByType = new Map<HookType, number>();
    for (const row of view.rows) {
      if (!row.latest || !(row.variant.ordinal === 1 || row.variant.changedAxis === "hook")) continue;
      const type = hookTypeOfRow(row, project);
      if (type) bestByType.set(type, Math.max(bestByType.get(type) ?? 0, row.value));
    }
    const types = [...bestByType.keys()].sort();
    for (let a = 0; a < types.length; a += 1) {
      for (let b = a + 1; b < types.length; b += 1) {
        const entry = tally(`hooks:${types[a]}:${types[b]}`);
        const won = (bestByType.get(types[a]) ?? 0) > (bestByType.get(types[b]) ?? 0);
        if (won) entry.yes += 1;
        else entry.no += 1;
        entry.evidence.push({ projectId: project.id, title: project.title, won });
      }
    }
  }

  const results: Finding[] = [];
  for (const [id, entry] of tallies) {
    const total = entry.yes + entry.no;
    if (total < 2) continue;
    const yesWins = entry.yes >= entry.no;
    const wins = yesWins ? entry.yes : entry.no;
    let lead: string;
    if (id.startsWith("hooks:")) {
      const [, first, second] = id.split(":") as [string, HookType, HookType];
      const [winner, loser] = yesWins ? [first, second] : [second, first];
      lead = `${HOOK_TYPE_LABELS[winner]} hooks beat ${HOOK_TYPE_LABELS[loser].toLowerCase()} hooks`;
    } else {
      lead = yesWins ? COMPARISONS[id].yes : COMPARISONS[id].no;
    }
    // An even split says nothing yet.
    if (wins * 2 === total) continue;
    results.push({
      key: id,
      statement: `${lead} in ${wins} of ${total} tests`,
      wins,
      total,
      evidence: entry.evidence.map((item) => ({
        projectId: item.projectId,
        title: item.title,
        agrees: item.won === yesWins,
      })),
    });
  }
  return results.sort((a, b) => b.wins / b.total - a.wins / a.total || b.total - a.total).slice(0, 10);
}
