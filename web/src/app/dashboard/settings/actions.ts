"use server";

import { refresh } from "next/cache";
import { requirePermission, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { getBaseUrl } from "@/lib/request";
import { setBusinessStatus, updateBusinessProfile, updateSettings } from "@/lib/services/businesses";
import { formValues } from "@/lib/services/form-result";
import type { FormResult } from "@/lib/services/form-result";
import { parseGuardrailsForm, parseProfileForm } from "@/lib/services/setup-forms";

const getter = (formData: FormData) => (name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
};

export async function saveProfileAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requirePermission("settings");
  const parsed = parseProfileForm(getter(formData));
  if (!parsed.ok) {
    return { ok: false, message: "Check the highlighted fields.", fields: parsed.fields, values: formValues(formData) };
  }
  const db = await getDb();
  await updateBusinessProfile(db, business, parsed.data, userActor(user), new Date(), await getBaseUrl());
  refresh();
  return { ok: true, message: "Profile saved. Your listing and the back of the card are up to date." };
}

export async function saveGuardrailsAction(_previous: FormResult, formData: FormData): Promise<FormResult> {
  const { business, user } = await requirePermission("settings");
  const parsed = parseGuardrailsForm(getter(formData), business.settings);
  if (!parsed.ok) {
    return { ok: false, message: "Check the highlighted fields.", fields: parsed.fields, values: formValues(formData) };
  }
  const db = await getDb();
  await updateSettings(db, business, parsed.data, userActor(user), new Date(), await getBaseUrl());
  refresh();
  return {
    ok: true,
    message:
      "Messaging limits saved. The weekly limit, quiet hours and auto-pause apply to every message from now on. Holdout and conversion window are defaults for new promotions; existing promotions keep their own.",
  };
}

/** Go live, pause or resume the program. Pausing stops new joins and stamps from tap keys. */
export async function setStatusAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("status");
  const status = formData.get("status");
  if (status !== "live" && status !== "paused") return;
  if (status === business.status) return;
  const db = await getDb();
  await setBusinessStatus(db, business, status, userActor(user), new Date());
  refresh();
}
