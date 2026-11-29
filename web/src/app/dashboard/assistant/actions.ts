"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { COPY_GOALS, aiConfigured, digestFacts, writeDigest, writeMessageVariants } from "@/lib/services/assistant";
import type { CopyResult, Digest } from "@/lib/services/assistant";
import { consumeRateLimit } from "@/lib/services/rate-limit";
import { FRIENDLY_ERRORS } from "@/lib/form-errors";

export type CopyState = { result?: CopyResult; error?: string } | null;

const copySchema = z.object({
  goal: z.enum(COPY_GOALS),
  details: z.string().trim().max(600, "Keep the details under 600 characters."),
});

/** Writes three message options for a goal (AI-03). The owner still chooses and sends. */
export async function generateCopy(_previous: CopyState, formData: FormData): Promise<CopyState> {
  const { business, program } = await requirePermission("campaigns");
  const parsed = copySchema.safeParse({ goal: formData.get("goal"), details: formData.get("details") ?? "" }, FRIENDLY_ERRORS);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const db = await getDb();
  if (aiConfigured()) {
    // AI calls cost money; keep one business from running up a bill by accident.
    const limit = await consumeRateLimit(db, `ai-copy:${business.id}`, 30, 3600);
    if (!limit.allowed) {
      return { error: `That's a lot of drafts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.` };
    }
  }
  return { result: await writeMessageVariants(business, program, parsed.data) };
}

/** Rewrites this week's summary with AI. Returns null when AI isn't configured or the limit is hit. */
export async function rewriteDigest(): Promise<Digest | null> {
  const { business, program } = await requirePermission("analytics");
  if (!aiConfigured()) return null;
  const db = await getDb();
  const limit = await consumeRateLimit(db, `ai-digest:${business.id}`, 12, 3600);
  if (!limit.allowed) return null;
  const facts = await digestFacts(db, business, program, new Date());
  return writeDigest(business, program, facts);
}
