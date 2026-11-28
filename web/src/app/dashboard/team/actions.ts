"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireBusiness, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { createStaffMember } from "@/lib/services/businesses";
import { formValues, zodFieldErrors } from "@/lib/services/form-result";
import type { FormResult } from "@/lib/services/form-result";
import { addManager, changeStaffPin, removeManager, removeUnusedStaff, setStaffActive } from "@/lib/services/staff";

const pinSchema = z.string().regex(/^\d{4,6}$/, "Use 4 to 6 digits.");

const OWNER_ONLY = "Only an owner can change who manages this business.";

export async function addStaffAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requireBusiness();
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Enter a name.").max(40, "Keep the name under 40 characters."),
      pin: pinSchema,
    })
    .safeParse({ name: formData.get("name"), pin: formData.get("pin") });
  if (!parsed.success) return { ok: false, fields: zodFieldErrors(parsed.error), values: formValues(formData) };
  const db = await getDb();
  const result = await createStaffMember(db, {
    businessId: business.id,
    name: parsed.data.name,
    pin: parsed.data.pin,
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) {
    return {
      ok: false,
      fields: {
        pin:
          result.reason === "pin_taken"
            ? "Someone on your team already uses that PIN. Pick a different one."
            : "Use 4 to 6 digits.",
      },
      values: formValues(formData),
    };
  }
  refresh();
  return { ok: true, message: `${result.staff.name} can now sign in to staff mode.` };
}

export async function changePinAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requireBusiness();
  const parsed = z
    .object({ staffId: z.string().min(1).max(64), pin: pinSchema })
    .safeParse({ staffId: formData.get("staffId"), pin: formData.get("pin") });
  if (!parsed.success) return { ok: false, fields: zodFieldErrors(parsed.error) };
  const db = await getDb();
  const result = await changeStaffPin(db, {
    businessId: business.id,
    staffId: parsed.data.staffId,
    pin: parsed.data.pin,
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) {
    if (result.reason === "not_found") return { ok: false, message: "That staff member wasn't found." };
    return {
      ok: false,
      fields: {
        pin:
          result.reason === "pin_taken"
            ? "Someone on your team already uses that PIN. Pick a different one."
            : "Use 4 to 6 digits.",
      },
    };
  }
  refresh();
  return { ok: true };
}

/** Deactivating stops the PIN from working right away; their past activity stays in the log. */
export async function toggleStaffAction(formData: FormData): Promise<void> {
  const { business, user } = await requireBusiness();
  const staffId = String(formData.get("staffId") ?? "").slice(0, 64);
  const active = formData.get("active") === "true";
  const db = await getDb();
  await setStaffActive(db, { businessId: business.id, staffId, active, actor: userActor(user), now: new Date() });
  refresh();
}

/** Removes someone added by mistake. People with logged activity can only be deactivated. */
export async function removeStaffAction(formData: FormData): Promise<void> {
  const { business, user } = await requireBusiness();
  const staffId = String(formData.get("staffId") ?? "").slice(0, 64);
  const db = await getDb();
  await removeUnusedStaff(db, { businessId: business.id, staffId, actor: userActor(user), now: new Date() });
  refresh();
}

export async function addManagerAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user, role } = await requireBusiness();
  if (role !== "owner") return { ok: false, message: OWNER_ONLY };
  const parsed = z
    .object({ email: z.email("Enter a valid email address.") })
    .safeParse({ email: formData.get("email") });
  if (!parsed.success) return { ok: false, fields: zodFieldErrors(parsed.error), values: formValues(formData) };
  const db = await getDb();
  const result = await addManager(db, {
    businessId: business.id,
    email: parsed.data.email,
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) {
    return {
      ok: false,
      fields: {
        email:
          result.reason === "no_user"
            ? "No Loop account uses that email yet. Ask them to create one at /signup, then add them here."
            : "They're already on your team.",
      },
      values: formValues(formData),
    };
  }
  refresh();
  return { ok: true, message: `${result.name} is now a manager.` };
}

export async function removeManagerAction(formData: FormData): Promise<void> {
  const { business, user, role } = await requireBusiness();
  if (role !== "owner") return;
  const userId = String(formData.get("userId") ?? "").slice(0, 64);
  if (userId === user.id) return;
  const db = await getDb();
  await removeManager(db, { businessId: business.id, userId, actor: userActor(user), now: new Date() });
  refresh();
}
