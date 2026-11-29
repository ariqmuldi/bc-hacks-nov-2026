import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { ProfileContext } from "@/lib/ai/writing";
import { writeProfile } from "@/lib/ai/writing";
import { db } from "@/lib/db";
import { competitors, creatorProfiles, creators, reels, type CreatorProfile } from "@/lib/db/schema";
import { median } from "@/lib/utils";
import type { ProfileAnswers, ProfileLearning, ReelFormat } from "@/types/domain";

export async function getProfile(creatorId: string): Promise<CreatorProfile> {
  const [existing] = await db.select().from(creatorProfiles).where(eq(creatorProfiles.creatorId, creatorId));
  if (existing) return existing;
  const [created] = await db.insert(creatorProfiles).values({ creatorId }).returning();
  return created;
}

/** The profile in the shape the writers use. Every idea, script and edit is generated from this. */
export async function profileContext(creatorId: string): Promise<ProfileContext> {
  const profile = await getProfile(creatorId);
  return {
    niche: profile.answers?.niche ?? "",
    audience: profile.answers?.audience ?? "their audience",
    feeling: profile.answers?.feeling ?? "",
    voice: profile.voice,
    topics: profile.topics,
    formats: profile.formats,
    hookStyles: profile.hookStyles,
    avoidWords: profile.avoidWords,
    learnings: profile.learnings.slice(-8).map((learning) => learning.text),
  };
}

export async function saveAnswers(creatorId: string, answers: ProfileAnswers): Promise<void> {
  await getProfile(creatorId);
  await db
    .update(creatorProfiles)
    .set({ answers, formats: answers.formats, updatedAt: new Date() })
    .where(eq(creatorProfiles.creatorId, creatorId));
}

/** Median views of the last 30 reels on the main feed. The yardstick every reel is scored against. */
export async function recomputeMedian(creatorId: string): Promise<number> {
  const recent = await db
    .select({ views: reels.views })
    .from(reels)
    .where(and(eq(reels.creatorId, creatorId), eq(reels.isTrial, false)))
    .orderBy(desc(reels.postedAt))
    .limit(30);
  const value = Math.round(median(recent.map((reel) => reel.views)));
  await db.update(creators).set({ medianViews: value }).where(eq(creators.id, creatorId));
  return value;
}

/** Writes the profile from the creator's answers, their reels and the accounts they watch. */
export async function generateProfile(creatorId: string): Promise<void> {
  const profile = await getProfile(creatorId);
  if (!profile.answers) return;
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  const own = await db
    .select()
    .from(reels)
    .where(and(eq(reels.creatorId, creatorId), eq(reels.isTrial, false)))
    .orderBy(desc(reels.postedAt))
    .limit(50);
  const tracked = await db.select().from(competitors).where(eq(competitors.creatorId, creatorId));
  const base = Math.max(1, creator?.medianViews ?? 0);
  const draft = await writeProfile({
    answers: profile.answers,
    competitors: tracked.map((competitor) => competitor.igUsername),
    reels: own.map((reel) => ({
      caption: reel.caption,
      transcript: reel.transcript,
      views: reel.views,
      multiple: reel.views / base,
      topic: reel.topic,
      hookType: reel.hookType,
      format: reel.format,
    })),
  });
  await db
    .update(creatorProfiles)
    .set({
      voice: draft.value.voice,
      topics: draft.value.topics,
      formats: draft.value.formats,
      hookStyles: draft.value.hookStyles,
      avoidWords: draft.value.avoidWords,
      generatedBy: draft.by,
      updatedAt: new Date(),
    })
    .where(eq(creatorProfiles.creatorId, creatorId));
}

export type ProfileEdit = {
  voice: string;
  topics: string[];
  formats: ReelFormat[];
  hookStyles: string[];
  avoidWords: string[];
};

export async function updateProfile(creatorId: string, edit: ProfileEdit): Promise<void> {
  await getProfile(creatorId);
  await db
    .update(creatorProfiles)
    .set({ ...edit, updatedAt: new Date() })
    .where(eq(creatorProfiles.creatorId, creatorId));
}

/** Every test result and dismissed idea is written back here, and fed into the next thing generated. */
export async function addLearning(creatorId: string, learning: Omit<ProfileLearning, "at">): Promise<void> {
  const profile = await getProfile(creatorId);
  const learnings = [...profile.learnings, { ...learning, at: new Date().toISOString() }].slice(-40);
  await db
    .update(creatorProfiles)
    .set({ learnings, updatedAt: new Date() })
    .where(eq(creatorProfiles.creatorId, creatorId));
}
