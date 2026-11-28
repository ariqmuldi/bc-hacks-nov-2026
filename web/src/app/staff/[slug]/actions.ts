"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getStaffContext } from "@/lib/auth/dal";
import type { StaffContext } from "@/lib/auth/dal";
import { createStaffSession, destroyStaffSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import type { Db } from "@/lib/db/client";
import { formatMoney } from "@/lib/format";
import { getClientIp } from "@/lib/request";
import { findStaffByPin } from "@/lib/services/businesses";
import { addStamps, loadContextBySlug, redeemReward, undoEvent } from "@/lib/services/cards";
import { consumeRateLimit } from "@/lib/services/rate-limit";
import {
  findCardById,
  findCardByScanCode,
  searchCards,
  setTapKeyActive,
  shiftActivity,
  staffCustomerView,
  touchStaff,
} from "@/lib/services/staff";
import type { ShiftItem, StaffCustomer } from "@/lib/services/staff";

const SIGNED_OUT = "Your staff session ended. Sign in again.";
const MAX_QUANTITY = 5;

export type PinState = { error: string } | null;

/** Signs a staff member in with their PIN (TAP-10). Limited to 8 tries per 5 minutes per network. */
export async function signInWithPin(_previous: PinState, formData: FormData): Promise<PinState> {
  const slug = String(formData.get("slug") ?? "");
  const pin = String(formData.get("pin") ?? "");
  const db = await getDb();
  const ctx = await loadContextBySlug(db, slug);
  if (!ctx) return { error: "This staff link isn't valid. Open staff mode from the dashboard." };

  // refresh() on the failure paths too: when the form is posted without JavaScript, Next
  // renders the page right after the action, and it only does that cleanly once the
  // action has asked for a refresh.
  const limit = await consumeRateLimit(db, `staff-pin:${ctx.business.id}:${await getClientIp()}`, 8, 300);
  // A second, business-wide limit slows down guessing spread across many networks.
  const overall = await consumeRateLimit(db, `staff-pin-all:${ctx.business.id}`, 60, 3600);
  if (!limit.allowed || !overall.allowed) {
    const wait = Math.max(limit.allowed ? 0 : limit.retryAfterSeconds, overall.allowed ? 0 : overall.retryAfterSeconds);
    refresh();
    return { error: `Too many tries. Wait ${Math.max(1, Math.ceil(wait / 60))} min and try again.` };
  }
  const staff = await findStaffByPin(db, ctx.business.id, pin);
  if (!staff) {
    refresh();
    return {
      error:
        limit.remaining > 0
          ? `That PIN doesn't match. ${limit.remaining} ${limit.remaining === 1 ? "try" : "tries"} left.`
          : "That PIN doesn't match.",
    };
  }
  await createStaffSession(staff.id, ctx.business.id);
  await touchStaff(db, staff.id, new Date());
  refresh();
  return null;
}

export async function signOutStaff(): Promise<void> {
  await destroyStaffSession();
  refresh();
}

type Session = { db: Db; ctx: StaffContext; now: Date };

async function staffSession(slug: string): Promise<Session | null> {
  const ctx = await getStaffContext(slug);
  if (!ctx) return null;
  return { db: await getDb(), ctx, now: new Date() };
}

export type LookupResult =
  | { ok: true; customers: StaffCustomer[] }
  | { ok: false; message: string; signedOut?: boolean };

/** Finds customers by card code, name or phone. */
export async function searchCustomers(slug: string, query: string): Promise<LookupResult> {
  const session = await staffSession(slug);
  if (!session) return { ok: false, message: SIGNED_OUT, signedOut: true };
  const { db, ctx, now } = session;
  const text = z.string().max(80).safeParse(query);
  if (!text.success) return { ok: true, customers: [] };
  const found = await searchCards(db, ctx.business.id, text.data, 6);
  const customers: StaffCustomer[] = [];
  for (const card of found) customers.push(await staffCustomerView(db, ctx, card, now));
  return { ok: true, customers };
}

/** Opens the customer whose card QR was just scanned. */
export async function openScannedCard(slug: string, scanned: string): Promise<LookupResult> {
  const session = await staffSession(slug);
  if (!session) return { ok: false, message: SIGNED_OUT, signedOut: true };
  const { db, ctx, now } = session;
  const card = await findCardByScanCode(db, ctx.business.id, scanned.slice(0, 300));
  if (!card) {
    return { ok: false, message: `That isn't a ${ctx.business.name} card. Ask the customer to open their card and try again.` };
  }
  return { ok: true, customers: [await staffCustomerView(db, ctx, card, now)] };
}

export type CounterResult =
  | {
      ok: true;
      /** Big line, e.g. "+2 stamps". */
      headline: string;
      /** Smaller lines under it. */
      notes: string[];
      tone: "good" | "info";
      customer: StaffCustomer;
      activity: ShiftItem[];
    }
  | { ok: false; message: string; signedOut?: boolean; customer?: StaffCustomer; activity?: ShiftItem[] };

const stampRequest = z.object({
  cardId: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  amountCents: z.number().int().min(0).max(1_000_000).nullable(),
});

/** Adds stamps for a visit; `quantity` covers group orders (TAP-11), `amountCents` is optional (TAP-13). */
export async function addStampsAtCounter(
  slug: string,
  input: { cardId: string; quantity: number; amountCents: number | null },
): Promise<CounterResult> {
  const session = await staffSession(slug);
  if (!session) return { ok: false, message: SIGNED_OUT, signedOut: true };
  const { db, ctx, now } = session;
  const parsed = stampRequest.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the number of stamps and the amount, then try again." };
  if (ctx.business.status === "paused") {
    return { ok: false, message: "The program is paused, so stamps are on hold. A manager can resume it in Settings." };
  }
  const card = await findCardById(db, ctx.business.id, parsed.data.cardId);
  if (!card) return { ok: false, message: "That card isn't from this business." };

  const result = await addStamps(db, {
    cardId: card.id,
    source: "staff",
    quantity: parsed.data.quantity,
    amountCents: parsed.data.amountCents,
    proof: "staff",
    actor: ctx.actor,
    enforceCooldown: false,
    now,
  });
  const activity = await shiftActivity(db, ctx.business, ctx.actor, now);
  if (!result.ok) {
    const customer = "card" in result ? await staffCustomerView(db, ctx, result.card, now) : undefined;
    const message =
      result.reason === "daily_limit"
        ? `This card already reached today's limit of ${ctx.program.dailyMaxStamps} stamps.`
        : result.reason === "blocked"
          ? "This card is blocked. Ask a manager before stamping it."
          : "That card couldn't be found.";
    return { ok: false, message, customer, activity };
  }

  const notes: string[] = [`Now at ${result.card.stamps}/${ctx.program.stampsRequired}.`];
  if (result.rewardsEarned > 0) {
    notes.unshift(
      result.rewardsEarned === 1
        ? `Card complete: a ${ctx.program.rewardTitle.toLowerCase()} is ready to redeem.`
        : `Card complete ${result.rewardsEarned} times: ${result.rewardsEarned} rewards are ready.`,
    );
  }
  if (result.offerApplied) notes.push(`${result.offerApplied.title} applied: ${result.bonusStamps} bonus.`);
  if (result.perk) notes.push(`Hand over: ${result.perk.title}. ${result.perk.description}`);
  if (result.limitedByDailyMax) {
    notes.push(`Trimmed to today's limit of ${ctx.program.dailyMaxStamps} stamps per card.`);
  }
  if (parsed.data.amountCents !== null) notes.push(`Order recorded: ${formatMoney(parsed.data.amountCents)}.`);
  return {
    ok: true,
    headline: `+${result.earned} ${result.earned === 1 ? "stamp" : "stamps"}`,
    notes,
    tone: result.rewardsEarned > 0 ? "good" : "info",
    customer: await staffCustomerView(db, ctx, result.card, now),
    activity,
  };
}

/** Uses one of the customer's waiting rewards, exactly once (SEC-04). */
export async function redeemAtCounter(slug: string, input: { cardId: string; rewardId: string }): Promise<CounterResult> {
  const session = await staffSession(slug);
  if (!session) return { ok: false, message: SIGNED_OUT, signedOut: true };
  const { db, ctx, now } = session;
  const parsed = z.object({ cardId: z.string().min(1).max(64), rewardId: z.string().min(1).max(64) }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "That reward couldn't be found." };
  const card = await findCardById(db, ctx.business.id, parsed.data.cardId);
  if (!card) return { ok: false, message: "That card isn't from this business." };

  const result = await redeemReward(db, {
    cardId: card.id,
    rewardId: parsed.data.rewardId,
    source: "staff",
    actor: ctx.actor,
    now,
  });
  const activity = await shiftActivity(db, ctx.business, ctx.actor, now);
  if (!result.ok) {
    const fresh = await findCardById(db, ctx.business.id, card.id);
    return {
      ok: false,
      message:
        result.reason === "no_reward"
          ? "That reward was already used or has expired."
          : result.reason === "blocked"
            ? "This card is blocked. Ask a manager."
            : "That card couldn't be found.",
      customer: fresh ? await staffCustomerView(db, ctx, fresh, now) : undefined,
      activity,
    };
  }
  return {
    ok: true,
    headline: `${result.reward.title} redeemed`,
    notes: ["Hand it over. This reward can't be used again."],
    tone: "good",
    customer: await staffCustomerView(db, ctx, result.card, now),
    activity,
  };
}

/** Reverses a stamp or redemption made in the last 10 minutes (TAP-12). */
export async function undoAtCounter(slug: string, eventId: string): Promise<CounterResult> {
  const session = await staffSession(slug);
  if (!session) return { ok: false, message: SIGNED_OUT, signedOut: true };
  const { db, ctx, now } = session;
  if (typeof eventId !== "string" || eventId.length > 64) return { ok: false, message: "Nothing to undo." };

  // Staff can only undo their own actions; owners and managers can undo anything from the dashboard.
  const mine = await shiftActivity(db, ctx.business, ctx.actor, now);
  if (!ctx.canManage && !mine.some((item) => item.eventId === eventId)) {
    return { ok: false, message: "You can only undo your own actions.", activity: mine };
  }
  const result = await undoEvent(db, { businessId: ctx.business.id, eventId, actor: ctx.actor, now });
  const activity = await shiftActivity(db, ctx.business, ctx.actor, now);
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.reason === "too_late"
          ? "It's been more than 10 minutes. Ask a manager to adjust the card from the dashboard."
          : "That action can't be undone.",
      activity,
    };
  }
  return {
    ok: true,
    headline: "Undone",
    notes: [`Card is back at ${result.card.stamps}/${ctx.program.stampsRequired}.`],
    tone: "info",
    customer: await staffCustomerView(db, ctx, result.card, now),
    activity,
  };
}

export type SimpleResult = { ok: boolean; message: string; signedOut?: boolean };

/** Switches off a lost or stolen tap key right away (SEC-03). Reactivating is done from the dashboard. */
export async function deactivateTapKeyAtCounter(slug: string, tapKeyId: string): Promise<SimpleResult> {
  const session = await staffSession(slug);
  if (!session) return { ok: false, message: SIGNED_OUT, signedOut: true };
  const { db, ctx, now } = session;
  if (typeof tapKeyId !== "string" || tapKeyId.length > 64) return { ok: false, message: "That tap key wasn't found." };
  const done = await setTapKeyActive(db, {
    businessId: ctx.business.id,
    tapKeyId,
    active: false,
    actor: ctx.actor,
    now,
  });
  if (!done) return { ok: false, message: "That tap key wasn't found." };
  refresh();
  return { ok: true, message: "Tap key switched off. Taps from it no longer count." };
}
