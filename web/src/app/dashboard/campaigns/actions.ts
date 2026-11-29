"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission, userActor } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { OFFER_KINDS, SEGMENTS } from "@/lib/db/json-types";
import type { CampaignVariant, OfferTemplate } from "@/lib/db/json-types";
import { MESSAGE_HARD_LIMIT } from "@/lib/domain/message-text";
import {
  cancelBroadcast,
  createBroadcast,
  promoteVariant,
  sendBroadcastNow,
  setAutomationActive,
  updateCampaignSettings,
} from "@/lib/services/campaigns";
import { zonedTimeToUtc } from "@/lib/time";

export type CampaignActionState = { ok: boolean; message: string; fields?: Record<string, string> } | null;

const id = z.string().min(1).max(64);
const body = z
  .string()
  .trim()
  .min(5, "Write a message of at least 5 characters.")
  .max(MESSAGE_HARD_LIMIT, `Keep it under ${MESSAGE_HARD_LIMIT} characters.`);

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return fields;
}

const offerSchema = z.object({
  kind: z.enum(OFFER_KINDS),
  title: z.string().trim().min(2, "Give the offer a short name.").max(40),
  description: z.string().trim().max(140),
  value: z.coerce.number().int().min(0).max(100),
  validDays: z.coerce.number().int().min(0).max(90),
});

/** Reads the optional offer block of a campaign form. */
function parseOffer(formData: FormData): { offer: OfferTemplate | null; errors: Record<string, string> } {
  if (formData.get("offerEnabled") !== "on") return { offer: null, errors: {} };
  const parsed = offerSchema.safeParse({
    kind: text(formData, "offerKind"),
    title: text(formData, "offerTitle"),
    description: text(formData, "offerDescription"),
    value: text(formData, "offerValue") || "0",
    validDays: text(formData, "offerValidDays") || "7",
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[`offer.${String(issue.path[0])}`] ??= issue.message;
    return { offer: null, errors };
  }
  const offer = parsed.data;
  if (offer.kind === "bonus_stamps" && offer.value < 1) {
    return { offer: null, errors: { "offer.value": "Enter how many bonus stamps, at least 1." } };
  }
  if (offer.kind === "percent_off" && offer.value < 1) {
    return { offer: null, errors: { "offer.value": "Enter the discount as a percent, at least 1." } };
  }
  return { offer, errors: {} };
}

/** "2026-12-01T10:30" as wall-clock time in the business's time zone. */
function parseLocalDateTime(value: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = zonedTimeToUtc(timeZone, year, month, day, hour, minute);
  return Number.isNaN(date.getTime()) ? null : date;
}

// --- Automations -----------------------------------------------------------------------------------

export async function toggleAutomationAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("campaigns");
  const parsed = z
    .object({ campaignId: id, active: z.enum(["true", "false"]) })
    .safeParse({ campaignId: formData.get("campaignId"), active: formData.get("active") });
  if (!parsed.success) return;
  await setAutomationActive(await getDb(), {
    businessId: business.id,
    campaignId: parsed.data.campaignId,
    active: parsed.data.active === "true",
    actor: userActor(user),
    now: new Date(),
  });
  refresh();
}

const settingsSchema = z.object({
  campaignId: id,
  bodyA: body,
  bodyB: z.string().trim().max(MESSAGE_HARD_LIMIT, `Keep it under ${MESSAGE_HARD_LIMIT} characters.`),
  shareB: z.coerce.number().int().min(0).max(100),
  holdoutPercent: z.coerce.number().int().min(0, "0 to 50.").max(50, "0 to 50."),
  priority: z.coerce.number().int().min(0, "0 to 100.").max(100, "0 to 100."),
  cooldownDays: z.coerce.number().int().min(0).max(3650),
  weeklyBudget: z.string().trim(),
});

/** Saves an automation's (or an unsent broadcast's) wording, offer and limits. */
export async function saveCampaignAction(_previous: CampaignActionState, formData: FormData): Promise<CampaignActionState> {
  const { business, user } = await requirePermission("campaigns");
  const parsed = settingsSchema.safeParse({
    campaignId: text(formData, "campaignId"),
    bodyA: text(formData, "bodyA"),
    bodyB: text(formData, "bodyB"),
    shareB: text(formData, "shareB") || "50",
    holdoutPercent: text(formData, "holdoutPercent") || "0",
    priority: text(formData, "priority") || "50",
    cooldownDays: text(formData, "cooldownDays") || "0",
    weeklyBudget: text(formData, "weeklyBudget"),
  });
  const offer = parseOffer(formData);
  if (!parsed.success || Object.keys(offer.errors).length > 0) {
    return {
      ok: false,
      message: "Check the highlighted fields.",
      fields: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...offer.errors },
    };
  }
  const data = parsed.data;
  let weeklyBudgetCents: number | null = null;
  if (data.weeklyBudget !== "") {
    const dollars = Number(data.weeklyBudget);
    if (!Number.isFinite(dollars) || dollars < 0) {
      return { ok: false, message: "Check the highlighted fields.", fields: { weeklyBudget: "Enter an amount in dollars, or leave it empty." } };
    }
    weeklyBudgetCents = Math.round(dollars * 100);
  }
  const testing = formData.get("testEnabled") === "on" && data.bodyB.length >= 5;
  const variants: CampaignVariant[] = testing
    ? [
        { id: "a", body: data.bodyA, weight: 100 - data.shareB },
        { id: "b", body: data.bodyB, weight: data.shareB },
      ]
    : [{ id: "a", body: data.bodyA, weight: 1 }];
  const result = await updateCampaignSettings(await getDb(), {
    businessId: business.id,
    campaignId: data.campaignId,
    settings: {
      variants,
      offerTemplate: offer.offer,
      holdoutPercent: data.holdoutPercent,
      priority: data.priority,
      cooldownDays: data.cooldownDays,
      weeklyBudgetCents,
    },
    actor: userActor(user),
    now: new Date(),
  });
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.reason === "locked"
          ? "This broadcast already went out, so it can't be changed."
          : result.reason === "no_message"
            ? "Write a message first."
            : "That campaign wasn't found.",
    };
  }
  refresh();
  return { ok: true, message: "Saved. New messages use these settings from now on." };
}

export async function promoteVariantAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("campaigns");
  const parsed = z
    .object({ campaignId: id, variantId: z.string().min(1).max(8) })
    .safeParse({ campaignId: formData.get("campaignId"), variantId: formData.get("variantId") });
  if (!parsed.success) return;
  await promoteVariant(await getDb(), {
    businessId: business.id,
    campaignId: parsed.data.campaignId,
    variantId: parsed.data.variantId,
    actor: userActor(user),
    now: new Date(),
  });
  refresh();
}

// --- Broadcasts ------------------------------------------------------------------------------------

const broadcastSchema = z.object({
  name: z.string().trim().max(60),
  segment: z.enum(SEGMENTS),
  bodyA: body,
  bodyB: z.string().trim().max(MESSAGE_HARD_LIMIT, `Keep it under ${MESSAGE_HARD_LIMIT} characters.`),
  holdoutPercent: z.coerce.number().int().min(0, "0 to 50.").max(50, "0 to 50."),
  mode: z.enum(["now", "schedule", "draft"]),
  scheduledFor: z.string(),
});

/** Creates a one-off message and sends it, schedules it or keeps it as a draft (AUTO-14). */
export async function createBroadcastAction(_previous: CampaignActionState, formData: FormData): Promise<CampaignActionState> {
  const { business, user } = await requirePermission("campaigns");
  const parsed = broadcastSchema.safeParse({
    name: text(formData, "name"),
    segment: text(formData, "segment"),
    bodyA: text(formData, "bodyA"),
    bodyB: text(formData, "bodyB"),
    holdoutPercent: text(formData, "holdoutPercent") || "0",
    mode: text(formData, "mode"),
    scheduledFor: text(formData, "scheduledFor"),
  });
  const offer = parseOffer(formData);
  const fields = { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...offer.errors };
  if (!parsed.success || Object.keys(fields).length > 0) {
    return { ok: false, message: "Check the highlighted fields.", fields };
  }
  const data = parsed.data;
  if (data.segment === "removed") {
    return {
      ok: false,
      message: "People who removed their card can't be messaged.",
      fields: { segment: "Pick a different audience." },
    };
  }
  const now = new Date();
  let scheduledFor: Date | null = null;
  if (data.mode === "schedule") {
    scheduledFor = parseLocalDateTime(data.scheduledFor, business.timezone);
    if (!scheduledFor) {
      return { ok: false, message: "Check the highlighted fields.", fields: { scheduledFor: "Pick a date and time." } };
    }
    if (scheduledFor.getTime() < now.getTime() + 60_000) {
      return { ok: false, message: "Check the highlighted fields.", fields: { scheduledFor: "Pick a time in the future." } };
    }
  }
  const testing = formData.get("testEnabled") === "on";
  if (testing && data.bodyB.length < 5) {
    return {
      ok: false,
      message: "Check the highlighted fields.",
      fields: { bodyB: "Write the second wording, or switch the test off." },
    };
  }
  const variants: CampaignVariant[] = testing
    ? [
        { id: "a", body: data.bodyA, weight: 1 },
        { id: "b", body: data.bodyB, weight: 1 },
      ]
    : [{ id: "a", body: data.bodyA, weight: 1 }];

  const db = await getDb();
  const created = await createBroadcast(db, {
    business,
    broadcast: {
      name: data.name || data.bodyA.split(/\s+/).slice(0, 5).join(" "),
      segment: data.segment,
      variants,
      offerTemplate: offer.offer,
      holdoutPercent: data.holdoutPercent,
      scheduledFor,
    },
    actor: userActor(user),
    now,
  });
  if (!created.ok) return { ok: false, message: "Write a message first.", fields: { bodyA: "Write a message first." } };

  if (data.mode === "now") {
    await sendBroadcastNow(db, { businessId: business.id, campaignId: created.campaign.id, actor: userActor(user), now });
    redirect(`/dashboard/campaigns/${created.campaign.id}?notice=sent`);
  }
  redirect(`/dashboard/campaigns/${created.campaign.id}?notice=${data.mode === "schedule" ? "scheduled" : "draft"}`);
}

export async function sendBroadcastAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("campaigns");
  const campaignId = id.safeParse(formData.get("campaignId"));
  if (!campaignId.success) return;
  const result = await sendBroadcastNow(await getDb(), {
    businessId: business.id,
    campaignId: campaignId.data,
    actor: userActor(user),
    now: new Date(),
  });
  if (result.ok) redirect(`/dashboard/campaigns/${campaignId.data}?notice=sent`);
  refresh();
}

export async function cancelBroadcastAction(formData: FormData): Promise<void> {
  const { business, user } = await requirePermission("campaigns");
  const campaignId = id.safeParse(formData.get("campaignId"));
  if (!campaignId.success) return;
  const cancelled = await cancelBroadcast(await getDb(), {
    businessId: business.id,
    campaignId: campaignId.data,
    actor: userActor(user),
    now: new Date(),
  });
  if (cancelled) redirect("/dashboard/campaigns?notice=cancelled");
  refresh();
}
