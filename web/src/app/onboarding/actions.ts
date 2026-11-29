"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission, requireUser, userActor } from "@/lib/auth/dal";
import { selectBusiness } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { CATEGORIES } from "@/lib/db/json-types";
import { businesses, programs } from "@/lib/db/schema";
import { defaultRewardLine, defaultTerms } from "@/lib/domain/defaults";
import { activateRecommendedCampaigns } from "@/lib/services/automations";
import { createBusiness, setBusinessStatus } from "@/lib/services/businesses";

export type OnboardingState = { error?: string; fields?: Record<string, string> } | null;

const optionalNumber = z.preprocess(
  (value) => (value === "" || value === null || value === undefined ? null : Number(value)),
  z.number().finite().nullable(),
);

const createSchema = z.object({
  name: z.string().trim().min(2, "Enter your business name.").max(60, "Keep the name under 60 characters."),
  category: z.enum(CATEGORIES),
  address: z.string().trim().max(120).default(""),
  city: z.string().trim().max(80).default(""),
  latitude: optionalNumber.refine((value) => value === null || Math.abs(value) <= 90, "Latitude looks wrong."),
  longitude: optionalNumber.refine((value) => value === null || Math.abs(value) <= 180, "Longitude looks wrong."),
  stampsRequired: z.coerce.number().int().min(2, "Use at least 2 stamps.").max(20, "Use at most 20 stamps."),
  rewardTitle: z.string().trim().min(2, "Describe the reward.").max(40, "Keep the reward under 40 characters."),
  rewardValue: z.coerce.number().min(0).max(1000),
  avgOrderValue: z.coerce.number().min(0.5, "Enter a typical order amount.").max(5000),
});

/** Step 1 of onboarding: the business and its program, from a category template (PRD §7.6). */
export async function createBusinessAction(_previous: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const user = await requireUser();
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
    return { fields };
  }
  const input = parsed.data;
  const db = await getDb();
  const now = new Date();
  const business = await createBusiness(db, {
    ownerUserId: user.id,
    name: input.name,
    category: input.category,
    address: input.address,
    city: input.city,
    latitude: input.latitude,
    longitude: input.longitude,
    now,
  });
  await db
    .update(programs)
    .set({
      stampsRequired: input.stampsRequired,
      rewardTitle: input.rewardTitle,
      rewardValueCents: Math.round(input.rewardValue * 100),
      terms: defaultTerms(input.stampsRequired, input.rewardTitle, 90),
      updatedAt: now,
    })
    .where(eq(programs.businessId, business.id));
  await db
    .update(businesses)
    .set({
      avgOrderValueCents: Math.round(input.avgOrderValue * 100),
      design: { ...business.design, rewardLine: defaultRewardLine(input.stampsRequired, input.rewardTitle) },
      updatedAt: now,
    })
    .where(and(eq(businesses.id, business.id)));
  await selectBusiness(business.id);
  redirect("/onboarding");
}

/** Switches on Welcome, Reward ready, Reward expiring and Win-back in one go. */
export async function enableRecommended(): Promise<void> {
  const { business } = await requirePermission("campaigns");
  const db = await getDb();
  await activateRecommendedCampaigns(db, business.id, new Date());
  refresh();
}

/**
 * Starts issuing cards. Listing in the consumer app waits for a platform admin to
 * verify the business (ADM-01); in local development it is verified right away so
 * the whole loop can be tried without the admin console.
 */
export async function goLive(): Promise<void> {
  const { business, user } = await requirePermission("status");
  const db = await getDb();
  const now = new Date();
  await setBusinessStatus(db, business, "live", userActor(user), now);
  const autoVerify = process.env.LOOP_AUTO_VERIFY
    ? process.env.LOOP_AUTO_VERIFY === "true"
    : process.env.NODE_ENV === "development";
  if (autoVerify && !business.verifiedAt) {
    await db.update(businesses).set({ verifiedAt: now }).where(eq(businesses.id, business.id));
  }
  redirect("/dashboard");
}
