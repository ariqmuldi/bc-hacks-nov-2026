import "server-only";
import { isProduction } from "@/lib/env";

export const SESSION_COOKIE = "loop_session";
export const BUSINESS_COOKIE = "loop_biz";
export const STAFF_COOKIE = "loop_staff";
export const DEVICE_COOKIE = "loop_device";
/** A friend's invite code, remembered so a later tap at the counter can still use it. */
export const REFERRAL_COOKIE = "loop_ref";

export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
export const STAFF_MAX_AGE = 60 * 60 * 12;
// Browsers cap cookie lifetime at 400 days.
export const DEVICE_MAX_AGE = 60 * 60 * 24 * 400;
export const REFERRAL_MAX_AGE = 60 * 60 * 24 * 30;

/**
 * Cookies are HTTP-only and set by the server, which keeps Safari from capping
 * their lifetime the way it does for script-written cookies. `secure` is skipped
 * for plain-HTTP local testing on a phone when LOOP_INSECURE_COOKIES=true.
 */
export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProduction && process.env.LOOP_INSECURE_COOKIES !== "true",
    path: "/",
    maxAge,
  };
}
