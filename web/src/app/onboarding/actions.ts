"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireCreator } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { creators } from "@/lib/db/schema";
import { PERSONAS } from "@/lib/instagram/personas";
import { enqueue } from "@/lib/jobs/queue";
import { cleanHandle } from "@/lib/services/competitors";
import {
  completeOnboarding,
  connectSimulated,
  submitAnswers,
  submitCompetitors,
} from "@/lib/services/onboarding";
import { updateProfile } from "@/lib/services/profile";
import { REEL_FORMATS, type ReelFormat } from "@/types/domain";
import { MAX_ACCOUNTS, MIN_ACCOUNTS } from "./_lib/handles";

export type FormState = { error: string | null };

function isFormat(value: unknown): value is ReelFormat {
  return typeof value === "string" && (REEL_FORMATS as readonly string[]).includes(value);
}

function formatsFrom(formData: FormData): ReelFormat[] {
  return [...new Set(formData.getAll("formats").filter(isFormat))];
}

/** Splits a text field into trimmed, de-duplicated entries. */
function entries(value: FormDataEntryValue | null, separator: RegExp, max: number, maxLength: number): string[] {
  const items = String(value ?? "")
    .split(separator)
    .map((item) => item.replace(/\s+/g, " ").trim().slice(0, maxLength))
    .filter(Boolean);
  return [...new Set(items)].slice(0, max);
}

/** Step 1, without a Meta app: connects one of the sample creators. */
export async function connectSimulatedAccount(formData: FormData): Promise<void> {
  const creator = await requireCreator();
  const key = String(formData.get("persona") ?? "");
  // Connecting resets the account's reels, so it is only allowed at the first step.
  if (creator.onboardingStep === "connect" && PERSONAS.some((persona) => persona.key === key)) {
    await connectSimulated(creator.id, key);
  }
  refresh();
}

/** Step 2: runs the reel import again after it failed. */
export async function retryImport(): Promise<void> {
  const creator = await requireCreator();
  if (creator.onboardingStep === "import") {
    await enqueue(
      "onboarding.import",
      { creatorId: creator.id },
      { creatorId: creator.id, dedupeKey: `import:${creator.id}` },
    );
  }
  refresh();
}

/** Step 2: goes back to pick another account when the import can't finish. */
export async function chooseDifferentAccount(): Promise<void> {
  const creator = await requireCreator();
  await db
    .update(creators)
    .set({ onboardingStep: "connect" })
    .where(and(eq(creators.id, creator.id), eq(creators.onboardingStep, "import")));
  refresh();
}

const answersSchema = z.object({
  niche: z.string().trim().min(3, "Say what your account is about in a few words.").max(200),
  audience: z.string().trim().min(3, "Say who you make reels for.").max(300),
  feeling: z.string().trim().min(2, "Say what you want people to feel.").max(200),
  formats: z.array(z.enum(REEL_FORMATS)).min(1, "Pick at least one format you like to make."),
  cadence: z.string().trim().min(1, "Choose how often you post.").max(60),
});

/** Step 3: the five short questions. */
export async function saveQuestions(_previous: FormState, formData: FormData): Promise<FormState> {
  const creator = await requireCreator();
  if (creator.onboardingStep !== "questions") {
    refresh();
    return { error: null };
  }
  const parsed = answersSchema.safeParse({
    niche: formData.get("niche") ?? "",
    audience: formData.get("audience") ?? "",
    feeling: formData.get("feeling") ?? "",
    formats: formatsFrom(formData),
    cadence: formData.get("cadence") ?? "",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your answers and try again." };
  }
  await submitAnswers(creator.id, parsed.data);
  refresh();
  return { error: null };
}

/** Step 4: 3 to 10 competitor or inspiration accounts. */
export async function saveCompetitors(_previous: FormState, formData: FormData): Promise<FormState> {
  const creator = await requireCreator();
  if (creator.onboardingStep !== "competitors") {
    refresh();
    return { error: null };
  }
  // Anything still sitting in the text box counts too.
  const typed = String(formData.get("draft") ?? "")
    .split(/[\s,]+/)
    .filter(Boolean);
  const raw = [...formData.getAll("handles").map(String), ...typed];
  const valid = [...new Set(raw.map(cleanHandle).filter((handle): handle is string => handle !== null))];
  const own = creator.igUsername?.toLowerCase();
  const handles = valid.filter((handle) => handle !== own);

  if (handles.length < MIN_ACCOUNTS) {
    const rejected = raw.length - valid.length;
    return {
      error:
        `Add at least ${MIN_ACCOUNTS} accounts. You have ${handles.length} so far.` +
        (rejected > 0 ? ` ${rejected} of the ones you entered aren't valid Instagram usernames.` : "") +
        (valid.length !== handles.length ? " Your own account doesn't count." : ""),
    };
  }
  if (handles.length > MAX_ACCOUNTS) {
    return { error: `That's ${handles.length} accounts. Keep it to ${MAX_ACCOUNTS} or fewer.` };
  }
  await submitCompetitors(creator.id, handles);
  refresh();
  return { error: null };
}

/** Step 5: writes the profile again after the first try failed. */
export async function retryProfile(): Promise<void> {
  const creator = await requireCreator();
  if (creator.onboardingStep === "profile") {
    await enqueue(
      "profile.generate",
      { creatorId: creator.id },
      { creatorId: creator.id, dedupeKey: `profile:${creator.id}` },
    );
  }
  refresh();
}

const profileSchema = z.object({
  voice: z.string().trim().min(10, "Describe how you talk in a sentence or two.").max(2000),
  topics: z.array(z.string()).min(1, "Add at least one topic you keep coming back to."),
  formats: z.array(z.enum(REEL_FORMATS)).min(1, "Pick at least one format."),
  hookStyles: z.array(z.string()),
  avoidWords: z.array(z.string()),
});

/** Step 5: saves the creator's edits to the profile and finishes onboarding. */
export async function finishProfile(_previous: FormState, formData: FormData): Promise<FormState> {
  const creator = await requireCreator();
  if (creator.onboardingStep === "done") redirect("/dashboard");
  if (creator.onboardingStep !== "profile") {
    refresh();
    return { error: null };
  }
  const parsed = profileSchema.safeParse({
    voice: formData.get("voice") ?? "",
    topics: entries(formData.get("topics"), /[\n,]/, 12, 60),
    formats: formatsFrom(formData),
    hookStyles: entries(formData.get("hookStyles"), /\n/, 10, 200),
    avoidWords: entries(formData.get("avoidWords"), /[\n,]/, 40, 40),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the profile and try again." };
  }
  await updateProfile(creator.id, parsed.data);
  await completeOnboarding(creator.id);
  redirect("/dashboard");
}
