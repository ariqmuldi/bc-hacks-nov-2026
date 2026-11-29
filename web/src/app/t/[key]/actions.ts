"use server";

import { z } from "zod";
import type { TapErrorReason, TapState } from "@/components/customer/types";
import { getStaffContext } from "@/lib/auth/dal";
import { clearReferralCode, readDeviceToken, readReferralCode, writeDeviceToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { getClientIp } from "@/lib/request";
import { loadTapKeyContext } from "@/lib/services/customer-view";
import { consumeRateLimit } from "@/lib/services/rate-limit";
import { claimTap, completeTap, joinFromTap } from "@/lib/services/tap-flow";

// Everyone at a café shares the shop's Wi-Fi address, so these limits are per minute
// and generous: they stop scripts, not a lunchtime rush.
const TAPS_PER_MINUTE = 120;
const JOINS_PER_HOUR = 240;

function failed(reason: TapErrorReason, retryAfterSeconds: number | null = null): TapState {
  return { status: "error", reason, retryAfterSeconds, card: null };
}

const claimSchema = z.object({
  key: z.string().min(1).max(64),
  k: z.string().max(128).nullish(),
  e: z.string().max(128).nullish(),
  c: z.string().max(128).nullish(),
});

/**
 * Runs when the tap screen opens. This is the step with side effects (it uses up the
 * one-time code and may add a stamp), which is why it is a POST from the page and
 * not part of loading the link: previews and prefetchers never trigger it.
 */
export async function claimTapAction(input: unknown): Promise<TapState> {
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return failed("invalid_link");
  try {
    const db = await getDb();
    const now = new Date();
    const limit = await consumeRateLimit(db, `tap:${await getClientIp()}`, TAPS_PER_MINUTE, 60, now);
    if (!limit.allowed) return failed("rate_limited", limit.retryAfterSeconds);

    // A program that isn't live yet can still be tried by its own signed-in team.
    const found = await loadTapKeyContext(db, parsed.data.key);
    const allowNotLive =
      found !== null && found.business.status !== "live" && (await getStaffContext(found.business.slug)) !== null;

    return await claimTap(db, {
      key: parsed.data.key,
      params: { k: parsed.data.k ?? null, e: parsed.data.e ?? null, c: parsed.data.c ?? null },
      deviceToken: await readDeviceToken(),
      allowNotLive,
      referralCode: await readReferralCode(),
      now,
    });
  } catch (error) {
    console.error("[loop] tap claim failed", error);
    return failed("unavailable");
  }
}

const joinSchema = z.object({
  sessionId: z.string().min(1).max(64),
  firstName: z.string().max(80),
  birthdayMonth: z.number().int().min(1).max(12).nullable(),
  birthdayDay: z.number().int().min(1).max(31).nullable(),
  marketingOptIn: z.boolean(),
});

export async function joinFromTapAction(input: unknown): Promise<TapState> {
  const parsed = joinSchema.safeParse(input);
  if (!parsed.success) return failed("invalid_link");
  try {
    const db = await getDb();
    const now = new Date();
    const limit = await consumeRateLimit(db, `join:${await getClientIp()}`, JOINS_PER_HOUR, 3600, now);
    if (!limit.allowed) return failed("rate_limited", limit.retryAfterSeconds);

    const { sessionId, ...details } = parsed.data;
    const { state, newDeviceToken, referred } = await joinFromTap(db, {
      sessionId,
      deviceToken: await readDeviceToken(),
      details,
      referralCode: await readReferralCode(),
      now,
    });
    // Remember this browser, so the next tap finds the card without asking anything.
    if (newDeviceToken) await writeDeviceToken(newDeviceToken);
    // An invite is used once.
    if (referred) await clearReferralCode();
    return state;
  } catch (error) {
    console.error("[loop] tap join failed", error);
    return failed("unavailable");
  }
}

const completeSchema = z.object({
  sessionId: z.string().min(1).max(64),
  action: z.enum(["redeem", "stamp"]),
});

export async function completeTapAction(input: unknown): Promise<TapState> {
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return failed("invalid_link");
  try {
    const db = await getDb();
    return await completeTap(db, { ...parsed.data, deviceToken: await readDeviceToken(), now: new Date() });
  } catch (error) {
    console.error("[loop] tap completion failed", error);
    return failed("unavailable");
  }
}
