import "server-only";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { competitorPosts, competitors, creators, type Competitor, type CompetitorPost } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { instagramFor, type InstagramClient } from "@/lib/instagram";
import { median } from "@/lib/utils";

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

export function cleanHandle(input: string): string | null {
  const handle = input
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?].*$/, "")
    .toLowerCase();
  return /^[a-z0-9._]{2,30}$/.test(handle) ? handle : null;
}

export async function listCompetitors(creatorId: string): Promise<Competitor[]> {
  return db.select().from(competitors).where(eq(competitors.creatorId, creatorId)).orderBy(competitors.createdAt);
}

export async function addCompetitors(creatorId: string, handles: string[]): Promise<number> {
  const existing = new Set((await listCompetitors(creatorId)).map((competitor) => competitor.igUsername));
  const fresh = [...new Set(handles)].filter((handle) => !existing.has(handle)).slice(0, 10 - existing.size);
  if (fresh.length === 0) return 0;
  await db
    .insert(competitors)
    .values(fresh.map((igUsername) => ({ id: newId("cmp"), creatorId, igUsername })))
    .onConflictDoNothing();
  return fresh.length;
}

export async function removeCompetitor(creatorId: string, competitorId: string): Promise<void> {
  await db.delete(competitors).where(and(eq(competitors.id, competitorId), eq(competitors.creatorId, creatorId)));
}

/**
 * Pulls recent posts for every tracked account and scores each one as an
 * outlier: its views divided by that account's own median. A post at 5x its
 * median is a signal even on a small account.
 */
export async function refreshCompetitors(creatorId: string): Promise<void> {
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!creator) return;
  const client = instagramFor(creator);
  const cutoff = new Date(Date.now() - THIRTY_DAYS);

  const seen = new Set<string>();
  // An account added while this is running is picked up before it finishes.
  for (let pass = 0; pass < 3; pass += 1) {
    const batch = (await listCompetitors(creatorId)).filter((competitor) => !seen.has(competitor.id));
    if (batch.length === 0) break;
    for (const competitor of batch) {
      seen.add(competitor.id);
      await refreshCompetitor(creatorId, client, competitor, cutoff);
    }
  }
}

async function refreshCompetitor(
  creatorId: string,
  client: InstagramClient,
  competitor: Competitor,
  cutoff: Date,
): Promise<void> {
  const found = await client.discover(competitor.igUsername);
  if (!found.ok) {
    await db
      .update(competitors)
      .set({ status: "unavailable", statusDetail: found.reason, lastFetchedAt: new Date() })
      .where(eq(competitors.id, competitor.id));
    return;
  }
  const accountMedian = Math.max(1, Math.round(median(found.posts.map((post) => post.views))));
  const recent = found.posts.filter((post) => post.postedAt >= cutoff);
  for (const post of recent) {
    const values = {
      caption: post.caption,
      permalink: post.permalink,
      views: post.views,
      likes: post.likes,
      comments: post.comments,
      postedAt: post.postedAt,
      outlierScore: Number((post.views / accountMedian).toFixed(2)),
    };
    await db
      .insert(competitorPosts)
      .values({ id: newId("cp"), competitorId: competitor.id, creatorId, igMediaId: post.igMediaId, ...values })
      .onConflictDoUpdate({ target: [competitorPosts.competitorId, competitorPosts.igMediaId], set: values });
  }
  // The feed is a rolling 30 days.
  await db
    .delete(competitorPosts)
    .where(and(eq(competitorPosts.competitorId, competitor.id), lt(competitorPosts.postedAt, cutoff)));
  await db
    .update(competitors)
    .set({
      status: "ok",
      statusDetail: found.posts.length === 0 ? "No recent video posts with public view counts." : null,
      followers: found.followers,
      medianViews: accountMedian,
      lastFetchedAt: new Date(),
    })
    .where(eq(competitors.id, competitor.id));
}

export type OutlierPost = CompetitorPost & { username: string; accountMedian: number };

/** The rolling 30-day feed of overperforming posts across all tracked accounts, strongest first. */
export async function outlierFeed(
  creatorId: string,
  options: { limit?: number; minScore?: number } = {},
): Promise<OutlierPost[]> {
  const rows = await db
    .select({ post: competitorPosts, username: competitors.igUsername, accountMedian: competitors.medianViews })
    .from(competitorPosts)
    .innerJoin(competitors, eq(competitors.id, competitorPosts.competitorId))
    .where(
      and(
        eq(competitorPosts.creatorId, creatorId),
        gte(competitorPosts.postedAt, new Date(Date.now() - THIRTY_DAYS)),
        gte(competitorPosts.outlierScore, options.minScore ?? 0),
      ),
    )
    .orderBy(desc(competitorPosts.outlierScore))
    .limit(options.limit ?? 40);
  return rows.map((row) => ({ ...row.post, username: row.username, accountMedian: row.accountMedian }));
}

export async function postsByIds(creatorId: string, ids: string[]): Promise<OutlierPost[]> {
  if (ids.length === 0) return [];
  const feed = await outlierFeed(creatorId, { limit: 400 });
  return feed.filter((post) => ids.includes(post.id));
}
