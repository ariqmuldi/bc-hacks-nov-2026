"use server";

import { and, asc, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { requireBusiness } from "@/lib/auth/dal";
import { DEVICE_COOKIE } from "@/lib/auth/cookies";
import { readDeviceToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { tapKeys } from "@/lib/db/schema";
import { discardDemoCard } from "@/lib/services/demo-card";
import { currentDisplayCode } from "@/lib/services/taps";

export type DemoTap = { ok: true; path: string } | { ok: false; message: string };

/** A fresh one-time tap link for this business, as if staff had just tapped a customer's phone. */
export async function newDemoTap(): Promise<DemoTap> {
  const { business } = await requireBusiness();
  const db = await getDb();
  const [tapKey] = await db
    .select()
    .from(tapKeys)
    .where(and(eq(tapKeys.businessId, business.id), eq(tapKeys.active, true)))
    .orderBy(asc(tapKeys.createdAt))
    .limit(1);
  if (!tapKey) return { ok: false, message: "Add a tap key first, under Tap keys." };
  const { code } = await currentDisplayCode(db, tapKey, new Date());
  return { ok: true, path: `/t/${tapKey.publicId}?k=${encodeURIComponent(code)}` };
}

/**
 * Makes this browser a stranger again, so the join flow can be replayed. The test card it
 * held at this business is deleted, so it doesn't stay behind as a fake member in
 * Customers, Analytics and campaign audiences.
 */
export async function forgetThisBrowser(): Promise<void> {
  const { business } = await requireBusiness();
  const db = await getDb();
  await discardDemoCard(db, { businessId: business.id, deviceToken: await readDeviceToken() });
  (await cookies()).delete(DEVICE_COOKIE);
  refresh();
}
