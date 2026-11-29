"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requirePermission, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/request";
import { STAMP_ICONS } from "@/lib/db/json-types";
import type { CardDesign } from "@/lib/db/json-types";
import { INVALID_COLOR_MESSAGE, publishBlocker } from "@/lib/domain/defaults";
import { publishDesign } from "@/lib/services/businesses";
import { FRIENDLY_ERRORS } from "@/lib/form-errors";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, INVALID_COLOR_MESSAGE);
// About 300 KB once base64-encoded: plenty for a logo, small enough to keep in a database row.
const image = z
  .string()
  .max(420_000, "That image is too large. Use one under 300 KB.")
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Upload a PNG, JPEG or WebP image.")
  .nullable();

const designSchema = z.object({
  backgroundColor: hex,
  foregroundColor: hex,
  labelColor: hex,
  accentColor: hex,
  stampIcon: z.enum(STAMP_ICONS),
  logoText: z.string().trim().min(1, "Add 1–3 characters.").max(3, "Use at most 3 characters."),
  logoDataUrl: image,
  heroDataUrl: image,
  programName: z.string().trim().min(1, "Give the card a title.").max(30, "Keep the title under 30 characters."),
  rewardLine: z.string().trim().min(1, "Describe the reward.").max(60, "Keep the reward line under 60 characters."),
});

export type DesignState = { ok: boolean; message: string } | null;

/** Publishes the card design to every existing card, silently (DES-05). */
export async function saveDesign(design: CardDesign): Promise<DesignState> {
  const { business, user } = await requirePermission("card");
  const parsed = designSchema.safeParse(design, FRIENDLY_ERRORS);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the design and try again." };
  const blocker = publishBlocker(parsed.data);
  if (blocker) return { ok: false, message: blocker };
  const next: CardDesign = { ...parsed.data, backgroundColor: parsed.data.backgroundColor.toUpperCase() };
  const db = await getDb();
  await publishDesign(db, business, next, userActor(user), new Date(), await getBaseUrl());
  refresh();
  return { ok: true, message: "Published. Wallet cards update quietly, with no notification." };
}
