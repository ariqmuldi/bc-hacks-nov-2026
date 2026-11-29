import "server-only";
import { cookies } from "next/headers";
import {
  BUSINESS_COOKIE,
  DEVICE_COOKIE,
  DEVICE_MAX_AGE,
  REFERRAL_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  STAFF_COOKIE,
  STAFF_MAX_AGE,
  cookieOptions,
} from "./cookies";
import { signToken } from "./tokens";

/** Signs the dashboard user in. Call from a Server Action or Route Handler. */
export async function createSession(userId: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, signToken({ uid: userId }, SESSION_MAX_AGE), cookieOptions(SESSION_MAX_AGE));
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(BUSINESS_COOKIE);
}

export async function selectBusiness(businessId: string): Promise<void> {
  const store = await cookies();
  store.set(BUSINESS_COOKIE, businessId, cookieOptions(SESSION_MAX_AGE));
}

export async function createStaffSession(staffId: string, businessId: string): Promise<void> {
  const store = await cookies();
  store.set(STAFF_COOKIE, signToken({ sid: staffId, bid: businessId }, STAFF_MAX_AGE), cookieOptions(STAFF_MAX_AGE));
}

export async function destroyStaffSession(): Promise<void> {
  (await cookies()).delete(STAFF_COOKIE);
}

/** The raw device token for this browser, if it has one. */
export async function readDeviceToken(): Promise<string | null> {
  return (await cookies()).get(DEVICE_COOKIE)?.value ?? null;
}

/** Remembers this browser as a customer's device. Call from a Server Action or Route Handler. */
export async function writeDeviceToken(deviceToken: string): Promise<void> {
  (await cookies()).set(DEVICE_COOKIE, deviceToken, cookieOptions(DEVICE_MAX_AGE));
}

/** The invite code this browser opened most recently, if any. Validated by whoever uses it. */
export async function readReferralCode(): Promise<string | null> {
  return (await cookies()).get(REFERRAL_COOKIE)?.value ?? null;
}

/** An invite is used once: forget it after this browser joins. */
export async function clearReferralCode(): Promise<void> {
  (await cookies()).delete(REFERRAL_COOKIE);
}
