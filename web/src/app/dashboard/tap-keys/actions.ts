"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requirePermission, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { formValues, zodFieldErrors } from "@/lib/services/form-result";
import type { FormResult } from "@/lib/services/form-result";
import { addTapKey, deleteUnusedTapKey, setTapKeyActive, updateTapKey } from "@/lib/services/staff";
import { FRIENDLY_ERRORS } from "@/lib/form-errors";

const nameSchema = z.string().trim().min(2, "Give the key a name, like \"Front counter\".").max(40, "Keep the name under 40 characters.");

const createSchema = z.object({
  name: nameSchema,
  mode: z.enum(["static", "secure"], "Choose what kind of tag this is."),
});

export async function createTapKeyAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requirePermission("tapKeys");
  const parsed = createSchema.safeParse({ name: formData.get("name"), mode: formData.get("mode") }, FRIENDLY_ERRORS);
  if (!parsed.success) return { ok: false, fields: zodFieldErrors(parsed.error), values: formValues(formData) };
  const db = await getDb();
  await addTapKey(db, {
    businessId: business.id,
    name: parsed.data.name,
    mode: parsed.data.mode,
    actor: userActor(user),
    now: new Date(),
  });
  refresh();
  return { ok: true, message: `Added "${parsed.data.name}".` };
}

export async function renameTapKeyAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requirePermission("tapKeys");
  const parsed = z
    .object({ tapKeyId: z.string().min(1).max(64), name: nameSchema })
    .safeParse({ tapKeyId: formData.get("tapKeyId"), name: formData.get("name") }, FRIENDLY_ERRORS);
  if (!parsed.success) return { ok: false, fields: zodFieldErrors(parsed.error), values: formValues(formData) };
  const db = await getDb();
  const done = await updateTapKey(db, {
    businessId: business.id,
    tapKeyId: parsed.data.tapKeyId,
    name: parsed.data.name,
    actor: userActor(user),
    now: new Date(),
  });
  if (!done) return { ok: false, message: "That tap key wasn't found." };
  refresh();
  return { ok: true };
}

/** Assigns a tap key to one staff member, so its taps are tied to a person (SEC-07). */
export async function assignTapKeyAction(tapKeyId: string, staffId: string | null): Promise<void> {
  const { business, user } = await requirePermission("tapKeys");
  const parsed = z
    .object({ tapKeyId: z.string().min(1).max(64), staffId: z.string().min(1).max(64).nullable() })
    .safeParse({ tapKeyId, staffId }, FRIENDLY_ERRORS);
  if (!parsed.success) return;
  const db = await getDb();
  await updateTapKey(db, {
    businessId: business.id,
    tapKeyId: parsed.data.tapKeyId,
    staffId: parsed.data.staffId,
    actor: userActor(user),
    now: new Date(),
  });
  refresh();
}

/** Switches a key off (lost or stolen) or back on. Works immediately (SEC-03). */
export async function toggleTapKeyAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("tapKeys");
  const tapKeyId = String(formData.get("tapKeyId") ?? "").slice(0, 64);
  const active = formData.get("active") === "true";
  const db = await getDb();
  await setTapKeyActive(db, { businessId: business.id, tapKeyId, active, actor: userActor(user), now: new Date() });
  refresh();
}

/** Deletes a key added by mistake. Keys that have been tapped can only be switched off. */
export async function deleteTapKeyAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("tapKeys");
  const tapKeyId = String(formData.get("tapKeyId") ?? "").slice(0, 64);
  const db = await getDb();
  await deleteUnusedTapKey(db, { businessId: business.id, tapKeyId, actor: userActor(user), now: new Date() });
  refresh();
}
