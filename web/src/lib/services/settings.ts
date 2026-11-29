import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { creators } from "@/lib/db/schema";
import { clamp } from "@/lib/utils";
import type { CreatorSettings, GraduationStrategy, PrimaryMetric } from "@/types/domain";

export type SettingsPatch = {
  primaryMetric?: PrimaryMetric;
  graduationStrategy?: GraduationStrategy;
  defaultVariantCount?: number;
  faceless?: Partial<CreatorSettings["faceless"]>;
};

const METRICS: PrimaryMetric[] = ["score", "views", "shares", "saves"];

/** Updates the creator's defaults for tests and faceless autopilot. Out-of-range values are clamped. */
export async function updateSettings(creatorId: string, patch: SettingsPatch): Promise<CreatorSettings | null> {
  const [creator] = await db.select({ settings: creators.settings }).from(creators).where(eq(creators.id, creatorId));
  if (!creator) return null;
  const current = creator.settings;
  const next: CreatorSettings = {
    primaryMetric: patch.primaryMetric && METRICS.includes(patch.primaryMetric) ? patch.primaryMetric : current.primaryMetric,
    graduationStrategy:
      patch.graduationStrategy === "MANUAL" || patch.graduationStrategy === "SS_PERFORMANCE"
        ? patch.graduationStrategy
        : current.graduationStrategy,
    defaultVariantCount:
      patch.defaultVariantCount === undefined
        ? current.defaultVariantCount
        : clamp(Math.round(patch.defaultVariantCount), 3, 15),
    faceless: {
      enabled: patch.faceless?.enabled ?? current.faceless.enabled,
      dailyCap:
        patch.faceless?.dailyCap === undefined
          ? current.faceless.dailyCap
          : clamp(Math.round(patch.faceless.dailyCap), 1, 5),
      requireApproval: patch.faceless?.requireApproval ?? current.faceless.requireApproval,
    },
  };
  await db.update(creators).set({ settings: next }).where(eq(creators.id, creatorId));
  return next;
}
