"use server";

import { refresh } from "next/cache";
import { requirePermission, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import type { Program } from "@/lib/db/schema";
import { rewardLineAfterProgramChange } from "@/lib/domain/defaults";
import { getBaseUrl } from "@/lib/request";
import { programChangeImpact, updateProgram } from "@/lib/services/businesses";
import type { ProgramInput } from "@/lib/services/businesses";
import { formValues } from "@/lib/services/form-result";
import type { FormResult } from "@/lib/services/form-result";
import { createOffer, deleteUnusedOffer, endOffer } from "@/lib/services/offers";
import {
  describeProgramChanges,
  describeProgramImpact,
  parseOfferForm,
  parseProgramForm,
} from "@/lib/services/setup-forms";
import type { ProgramFormValues } from "@/lib/services/setup-forms";

function currentRules(program: Program): ProgramInput {
  return {
    name: program.name,
    stampsRequired: program.stampsRequired,
    stampsPerVisit: program.stampsPerVisit,
    rewardTitle: program.rewardTitle,
    rewardDescription: program.rewardDescription,
    rewardValueCents: program.rewardValueCents,
    rewardCostCents: program.rewardCostCents,
    welcomeStamps: program.welcomeStamps,
    cooldownMinutes: program.cooldownMinutes,
    dailyMaxStamps: program.dailyMaxStamps,
    rewardExpiryDays: program.rewardExpiryDays,
    terms: program.terms,
  };
}

export type ProgramPreview =
  | {
      ok: true;
      changes: string[];
      impact: string[];
      /** Set when the card's custom reward line may now contradict the new rules. */
      rewardLine?: { current: string; suggested: string };
    }
  | { ok: false; message: string; fields: Record<string, string> };

/** Shows what a save would change and who it touches, before anything is saved (PROG-07). */
export async function previewProgramAction(values: ProgramFormValues): Promise<ProgramPreview> {
  const { business, program } = await requirePermission("program");
  const parsed = parseProgramForm(values);
  if (!parsed.ok) return { ok: false, message: "Check the highlighted fields.", fields: parsed.fields };
  const current = currentRules(program);
  const changes = describeProgramChanges(current, parsed.data);
  if (changes.length === 0) return { ok: true, changes: [], impact: [] };
  const db = await getDb();
  const impact = await programChangeImpact(db, business, program, parsed.data.stampsRequired);
  const rewardLine = rewardLineAfterProgramChange(business.design.rewardLine, current, parsed.data);
  return {
    ok: true,
    changes,
    impact: describeProgramImpact(current, parsed.data, impact),
    rewardLine:
      rewardLine.kind === "stale" ? { current: business.design.rewardLine, suggested: rewardLine.suggested } : undefined,
  };
}

/**
 * `updateRewardLine` swaps a custom reward line for the generated one. The new text is
 * worked out on the server from the parsed rules, never taken from the client.
 */
export async function saveProgramAction(
  values: ProgramFormValues,
  options: { updateRewardLine?: boolean } = {},
): Promise<FormResult> {
  const { business, program, user } = await requirePermission("program");
  const parsed = parseProgramForm(values);
  if (!parsed.ok) return { ok: false, message: "Check the highlighted fields.", fields: parsed.fields };
  const db = await getDb();
  await updateProgram(db, business, program, parsed.data, userActor(user), new Date(), await getBaseUrl(), {
    updateRewardLine: options?.updateRewardLine === true,
  });
  refresh();
  return { ok: true, message: "Program saved. Existing cards are updating quietly." };
}

export async function createOfferAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requirePermission("campaigns");
  const now = new Date();
  const parsed = parseOfferForm(
    (name) => {
      const value = formData.get(name);
      return typeof value === "string" ? value : null;
    },
    business.timezone,
    now,
  );
  if (!parsed.ok) return { ok: false, fields: parsed.fields, values: formValues(formData) };
  const db = await getDb();
  const offer = await createOffer(db, { businessId: business.id, ...parsed.data, actor: userActor(user), now });
  refresh();
  return { ok: true, message: `"${offer.title}" is set up.` };
}

/** Ends an offer now. Customers who already used it keep what they got. */
export async function endOfferAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("campaigns");
  const offerId = String(formData.get("offerId") ?? "").slice(0, 64);
  const db = await getDb();
  await endOffer(db, { businessId: business.id, offerId, actor: userActor(user), now: new Date() });
  refresh();
}

/** Deletes an offer nobody has used. Used offers stay in the list as ended. */
export async function deleteOfferAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("campaigns");
  const offerId = String(formData.get("offerId") ?? "").slice(0, 64);
  const db = await getDb();
  await deleteUnusedOffer(db, { businessId: business.id, offerId, actor: userActor(user), now: new Date() });
  refresh();
}
