import "server-only";
import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { writeIdeas, type IdeaSource } from "@/lib/ai/writing";
import { db } from "@/lib/db";
import { creators, ideas, projects, reels, tests, type Idea } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { activeCreatorJobs, enqueue } from "@/lib/jobs/queue";
import { dayKey } from "@/lib/utils";
import { outlierFeed } from "./competitors";
import { addLearning, profileContext } from "./profile";

const IDEAS_PER_DAY = 5;

/** Topics that have won a test for this creator, most wins first. */
export async function winningTopics(creatorId: string): Promise<Array<{ topic: string; wins: number }>> {
  const rows = await db
    .select({ topic: projects.topic })
    .from(tests)
    .innerJoin(projects, eq(projects.id, tests.projectId))
    .where(and(eq(tests.creatorId, creatorId), inArray(tests.status, ["decided", "pushed"])));
  const counts = new Map<string, number>();
  for (const row of rows) if (row.topic) counts.set(row.topic, (counts.get(row.topic) ?? 0) + 1);
  return [...counts.entries()].map(([topic, wins]) => ({ topic, wins })).sort((a, b) => b.wins - a.wins);
}

/** Writes the day's five ideas from the competitor outlier feed, filtered through the creator profile. */
export async function generateIdeas(creatorId: string, date: string): Promise<number> {
  const existing = await db
    .select({ id: ideas.id })
    .from(ideas)
    .where(and(eq(ideas.creatorId, creatorId), eq(ideas.batchDate, date), eq(ideas.kind, "daily")));
  if (existing.length >= IDEAS_PER_DAY) return 0;

  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!creator) return 0;

  let sources: IdeaSource[] = (await outlierFeed(creatorId, { limit: 24, minScore: 1.4 })).map((post) => ({
    id: post.id,
    username: post.username,
    caption: post.caption,
    views: post.views,
    outlierScore: post.outlierScore,
  }));
  if (sources.length === 0) {
    // No competitor data yet. Fall back to what has worked on the creator's own account.
    const own = await db
      .select()
      .from(reels)
      .where(and(eq(reels.creatorId, creatorId), eq(reels.isTrial, false)))
      .orderBy(desc(reels.views))
      .limit(12);
    sources = own.map((reel) => ({
      id: reel.id,
      username: creator.igUsername ?? "you",
      caption: reel.caption,
      views: reel.views,
      outlierScore: reel.views / Math.max(1, creator.medianViews),
    }));
  }
  if (sources.length === 0) return 0;

  const since = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  const recent = await db
    .select({ title: ideas.title, status: ideas.status, reason: ideas.dismissReason })
    .from(ideas)
    .where(and(eq(ideas.creatorId, creatorId), gte(ideas.createdAt, since)));
  const winners = await winningTopics(creatorId);

  const drafts = await writeIdeas({
    profile: await profileContext(creatorId),
    sources,
    avoidTitles: recent.map((idea) => idea.title),
    dismissed: recent.filter((idea) => idea.status === "dismissed").map((idea) => ({ title: idea.title, reason: idea.reason })),
    winningTopics: winners.map((entry) => entry.topic),
    count: IDEAS_PER_DAY - existing.length,
  });

  // Topics that have won more than once go to the top of the list.
  const repeatWinners = new Set(winners.filter((entry) => entry.wins > 1).map((entry) => entry.topic.toLowerCase()));
  const ordered = [...drafts.value].sort(
    (a, b) => Number(repeatWinners.has(b.topic.toLowerCase())) - Number(repeatWinners.has(a.topic.toLowerCase())),
  );
  const base = Date.now();
  for (const [index, draft] of ordered.entries()) {
    await db.insert(ideas).values({
      id: newId("idea"),
      creatorId,
      batchDate: date,
      kind: "daily",
      title: draft.title,
      angle: draft.angle,
      why: draft.why,
      topic: draft.topic,
      format: draft.format,
      hooks: draft.hooks,
      sourcePostIds: draft.sourcePostIds,
      generatedBy: drafts.by,
      // Keeps the list in the order it was ranked.
      createdAt: new Date(base + index),
    });
  }
  return ordered.length;
}

export type TodaysIdeas = { date: string; ideas: Idea[]; generating: boolean };

/** Today's ideas. If none exist yet, starts generating them and says so. */
export async function todaysIdeas(creatorId: string): Promise<TodaysIdeas> {
  const date = dayKey(new Date());
  const rows = await db
    .select()
    .from(ideas)
    .where(and(eq(ideas.creatorId, creatorId), eq(ideas.batchDate, date), eq(ideas.kind, "daily")))
    .orderBy(ideas.createdAt);
  if (rows.length === 0) {
    await enqueue("ideas.generate", { creatorId, date }, { creatorId, dedupeKey: `ideas:${creatorId}:${date}` });
  }
  const running = await activeCreatorJobs(creatorId, ["ideas.generate", "competitors.refresh"]);
  return { date, ideas: rows.filter((idea) => idea.status !== "dismissed"), generating: rows.length === 0 && running.length > 0 };
}

export async function savedIdeas(creatorId: string): Promise<Idea[]> {
  return db
    .select()
    .from(ideas)
    .where(and(eq(ideas.creatorId, creatorId), eq(ideas.status, "saved")))
    .orderBy(desc(ideas.createdAt))
    .limit(30);
}

export async function getIdea(creatorId: string, ideaId: string): Promise<Idea | null> {
  const [idea] = await db.select().from(ideas).where(and(eq(ideas.id, ideaId), eq(ideas.creatorId, creatorId)));
  return idea ?? null;
}

export async function saveIdea(creatorId: string, ideaId: string, saved: boolean): Promise<void> {
  await db
    .update(ideas)
    .set({ status: saved ? "saved" : "new" })
    .where(and(eq(ideas.id, ideaId), eq(ideas.creatorId, creatorId), ne(ideas.status, "started")));
}

export const DISMISS_REASONS = [
  "Not my niche",
  "Done it before",
  "Too hard to film",
  "Doesn't sound like me",
  "Not interested",
] as const;

/** "Not for me": hides the idea and teaches the profile why. */
export async function dismissIdea(creatorId: string, ideaId: string, reason: string): Promise<void> {
  const idea = await getIdea(creatorId, ideaId);
  if (!idea) return;
  await db.update(ideas).set({ status: "dismissed", dismissReason: reason }).where(eq(ideas.id, ideaId));
  await addLearning(creatorId, {
    kind: "idea_dismissed",
    text: `Passed on the idea "${idea.title}" (${idea.topic}): ${reason.toLowerCase()}.`,
    ideaId,
  });
}
