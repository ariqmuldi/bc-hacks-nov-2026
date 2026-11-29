"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { enqueue } from "@/lib/jobs/queue";
import { updateProfile } from "@/lib/services/profile";
import { updateSettings } from "@/lib/services/settings";
import { REEL_FORMATS, type ReelFormat } from "@/types/domain";

const profileSchema = z.object({
  voice: z.string().max(2000),
  topics: z.array(z.string().min(1).max(60)).max(12),
  formats: z.array(z.enum(REEL_FORMATS)).max(REEL_FORMATS.length),
  hookStyles: z.array(z.string().min(1).max(240)).max(10),
  avoidWords: z.array(z.string().min(1).max(40)).max(30),
});

/** Splits a free-text field into a tidy list: trimmed, de-duplicated and capped. */
function items(value: FormDataEntryValue | null, separator: RegExp, limit: number, length: number): string[] {
  const parts = String(value ?? "")
    .split(separator)
    .map((part) => part.replace(/\s+/g, " ").trim().slice(0, length))
    .filter(Boolean);
  return [...new Set(parts)].slice(0, limit);
}

function isFormat(value: unknown): value is ReelFormat {
  return typeof value === "string" && (REEL_FORMATS as readonly string[]).includes(value);
}

/** Saves the creator's edits to their profile. Everything generated after this is written from it. */
export async function saveProfile(formData: FormData): Promise<void> {
  const creator = await requireOnboardedCreator();
  const parsed = profileSchema.safeParse({
    voice: String(formData.get("voice") ?? "").trim().slice(0, 2000),
    topics: items(formData.get("topics"), /[,\n]/, 12, 60),
    formats: [...new Set(formData.getAll("formats").filter(isFormat))],
    hookStyles: items(formData.get("hookStyles"), /\n/, 10, 240),
    avoidWords: items(formData.get("avoidWords"), /[,\n]/, 30, 40),
  });
  if (parsed.success) await updateProfile(creator.id, parsed.data);
  refresh();
}

/** "Rewrite from my reels": drafts the profile again from the answers and the last 50 reels. */
export async function rewriteProfile(): Promise<void> {
  const creator = await requireOnboardedCreator();
  await enqueue("profile.generate", { creatorId: creator.id }, { creatorId: creator.id, dedupeKey: `profile:${creator.id}` });
  refresh();
}

const defaultsSchema = z.object({
  primaryMetric: z.enum(["score", "views", "shares", "saves"]),
  graduationStrategy: z.enum(["MANUAL", "SS_PERFORMANCE"]),
  defaultVariantCount: z.coerce.number().int().min(3).max(15),
});

/** Saves the defaults new tests start with. */
export async function saveTestDefaults(formData: FormData): Promise<void> {
  const creator = await requireOnboardedCreator();
  const parsed = defaultsSchema.safeParse({
    primaryMetric: formData.get("primaryMetric"),
    graduationStrategy: formData.get("graduationStrategy"),
    defaultVariantCount: formData.get("defaultVariantCount"),
  });
  if (parsed.success) await updateSettings(creator.id, parsed.data);
  refresh();
}

/** Pulls the account's latest reels and metrics again. */
export async function reimportReels(): Promise<void> {
  const creator = await requireOnboardedCreator();
  await enqueue("onboarding.import", { creatorId: creator.id }, { creatorId: creator.id, dedupeKey: `import:${creator.id}` });
  refresh();
}
