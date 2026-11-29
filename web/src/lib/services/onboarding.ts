import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { labelReels } from "@/lib/ai/writing";
import { encryptJson } from "@/lib/crypto";
import { db } from "@/lib/db";
import { creators, reels, type Creator } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { instagramFor, personaKeyOf, simulatedUserId } from "@/lib/instagram";
import type { StoredTokens } from "@/lib/instagram/oauth";
import { personaByKey } from "@/lib/instagram/personas";
import type { IgAccount } from "@/lib/instagram/types";
import { enqueue } from "@/lib/jobs/queue";
import { dayKey } from "@/lib/utils";
import type { ProfileAnswers } from "@/types/domain";
import { addCompetitors } from "./competitors";
import { recomputeMedian, saveAnswers } from "./profile";

/**
 * Prepares for a (re)connection. Reels imported from one account don't belong
 * in another account's library or median, so a change of account clears them.
 * Returns the step to continue from: someone who already finished onboarding
 * stays finished and just gets their reels re-imported.
 */
async function prepareConnection(creatorId: string, nextIgUserId: string): Promise<"import" | "done"> {
  const [creator] = await db
    .select({ igUserId: creators.igUserId, step: creators.onboardingStep })
    .from(creators)
    .where(eq(creators.id, creatorId));
  if (creator?.igUserId && creator.igUserId !== nextIgUserId) {
    await db.delete(reels).where(and(eq(reels.creatorId, creatorId), isNull(reels.variantId)));
  }
  return creator?.step === "done" ? "done" : "import";
}

/** Connects a made-up account so the product can be used without a Meta app. */
export async function connectSimulated(creatorId: string, personaKey: string): Promise<void> {
  const persona = personaByKey(personaKey);
  const onboardingStep = await prepareConnection(creatorId, simulatedUserId(persona.key));
  await db
    .update(creators)
    .set({
      igMode: "simulated",
      igUserId: simulatedUserId(persona.key),
      igUsername: persona.handle,
      igFollowers: persona.followers,
      fbPageId: null,
      tokensEnc: null,
      onboardingStep,
    })
    .where(eq(creators.id, creatorId));
  await enqueue("onboarding.import", { creatorId }, { creatorId, dedupeKey: `import:${creatorId}` });
}

export async function connectLive(creatorId: string, account: IgAccount, tokens: StoredTokens): Promise<void> {
  const onboardingStep = await prepareConnection(creatorId, account.igUserId);
  await db
    .update(creators)
    .set({
      igMode: "live",
      igUserId: account.igUserId,
      igUsername: account.username,
      igFollowers: account.followers,
      fbPageId: account.fbPageId,
      tokensEnc: encryptJson(tokens),
      onboardingStep,
    })
    .where(eq(creators.id, creatorId));
  await enqueue("onboarding.import", { creatorId }, { creatorId, dedupeKey: `import:${creatorId}` });
}

/** Imports the last 50 reels with captions, transcripts where available, and metrics. */
export async function importReels(creatorId: string): Promise<number> {
  const [creator] = await db.select().from(creators).where(eq(creators.id, creatorId));
  if (!creator) return 0;
  const found = await instagramFor(creator).listReels(50);

  const unlabelled = found.filter((reel) => !reel.labels);
  const labels = await labelReels(unlabelled.map((reel) => ({ caption: reel.caption, transcript: reel.transcript })));
  const labelFor = new Map(unlabelled.map((reel, index) => [reel.igMediaId, labels[index]]));

  for (const reel of found) {
    const label = reel.labels ?? labelFor.get(reel.igMediaId);
    const values = {
      caption: reel.caption,
      transcript: reel.transcript,
      permalink: reel.permalink,
      thumbnailUrl: reel.thumbnailUrl,
      durationSec: reel.durationSec,
      postedAt: reel.postedAt,
      format: label?.format ?? null,
      topic: label?.topic ?? null,
      hookType: label?.hookType ?? null,
      views: reel.metrics.views,
      reach: reel.metrics.reach,
      likes: reel.metrics.likes,
      comments: reel.metrics.comments,
      shares: reel.metrics.shares,
      saves: reel.metrics.saves,
      skipRate: reel.metrics.skipRate || null,
      watchTimeSec: reel.metrics.watchTimeSec || null,
    };
    await db
      .insert(reels)
      .values({ id: newId("reel"), creatorId, igMediaId: reel.igMediaId, ...values })
      .onConflictDoUpdate({ target: [reels.creatorId, reels.igMediaId], set: values });
  }
  await recomputeMedian(creatorId);
  await db
    .update(creators)
    .set({ onboardingStep: "questions" })
    .where(and(eq(creators.id, creatorId), eq(creators.onboardingStep, "import")));
  return found.length;
}

/** Sensible starting answers for a simulated account, so the questions aren't a blank page. */
export function suggestedAnswers(creator: Creator): ProfileAnswers | null {
  const key = personaKeyOf(creator);
  if (!key) return null;
  const persona = personaByKey(key);
  return {
    niche: persona.niche,
    audience: persona.audience,
    feeling: persona.feeling,
    formats: persona.formats,
    cadence: persona.cadence,
  };
}

export function suggestedCompetitors(creator: Creator): string[] {
  const key = personaKeyOf(creator);
  return key ? personaByKey(key).competitors : [];
}

export async function submitAnswers(creatorId: string, answers: ProfileAnswers): Promise<void> {
  await saveAnswers(creatorId, answers);
  await db
    .update(creators)
    .set({ onboardingStep: "competitors" })
    .where(and(eq(creators.id, creatorId), eq(creators.onboardingStep, "questions")));
}

export async function submitCompetitors(creatorId: string, handles: string[]): Promise<void> {
  await addCompetitors(creatorId, handles);
  await db
    .update(creators)
    .set({ onboardingStep: "profile" })
    .where(and(eq(creators.id, creatorId), eq(creators.onboardingStep, "competitors")));
  await enqueue("competitors.refresh", { creatorId }, { creatorId, dedupeKey: `refresh:${creatorId}` });
  await enqueue("profile.generate", { creatorId }, { creatorId, dedupeKey: `profile:${creatorId}` });
}

export async function completeOnboarding(creatorId: string): Promise<void> {
  await db.update(creators).set({ onboardingStep: "done" }).where(eq(creators.id, creatorId));
  const date = dayKey(new Date());
  await enqueue("ideas.generate", { creatorId, date }, { creatorId, dedupeKey: `ideas:${creatorId}:${date}` });
}
