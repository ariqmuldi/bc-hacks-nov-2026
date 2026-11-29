"use server";

import { z } from "zod";
import { getStaffContext } from "@/lib/auth/dal";
import { clearReferralCode, readDeviceToken, writeDeviceToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { getClientIp } from "@/lib/request";
import { consumeRateLimit } from "@/lib/services/rate-limit";
import { joinByQr } from "@/lib/services/tap-flow";

const schema = z.object({
  slug: z.string().min(1).max(64),
  firstName: z.string().max(80),
  birthdayMonth: z.number().int().min(1).max(12).nullable(),
  birthdayDay: z.number().int().min(1).max(31).nullable(),
  marketingOptIn: z.boolean(),
  /** A friend's invite shown on the page; checked again on the server before it counts. */
  referralCode: z.string().max(32).nullish(),
});

export type QrJoinState = { ok: true; accessToken: string } | { ok: false; message: string };

const MESSAGES = {
  not_found: "We couldn't find this program. Ask the team for a new code.",
  not_live: "This program isn't live yet. Check back soon.",
  blocked: "This card can't be used here. Please speak to the team.",
} as const;

/** Joins from the counter poster. Gives the customer a card; it never adds a visit stamp (TAP-05). */
export async function joinByQrAction(input: unknown): Promise<QrJoinState> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Something in the form didn't look right. Please try again." };
  try {
    const db = await getDb();
    const now = new Date();
    const limit = await consumeRateLimit(db, `join:${await getClientIp()}`, 240, 3600, now);
    if (!limit.allowed) return { ok: false, message: "Too many sign-ups from this network. Try again in a few minutes." };

    const { slug, referralCode, ...details } = parsed.data;
    const { result, newDeviceToken } = await joinByQr(db, {
      slug,
      deviceToken: await readDeviceToken(),
      details,
      referralCode,
      // The business's own signed-in team can try the join before going live.
      allowNotLive: (await getStaffContext(slug)) !== null,
      now,
    });
    if (newDeviceToken) await writeDeviceToken(newDeviceToken);
    if (!result.ok) return { ok: false, message: MESSAGES[result.reason] };
    if (result.referred) await clearReferralCode();
    return { ok: true, accessToken: result.accessToken };
  } catch (error) {
    console.error("[loop] QR join failed", error);
    return { ok: false, message: "We couldn't add your card. Check your connection and try again." };
  }
}
