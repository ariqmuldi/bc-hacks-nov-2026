import { NextResponse } from "next/server";
import { REFERRAL_COOKIE, REFERRAL_MAX_AGE, cookieOptions } from "@/lib/auth/cookies";
import { getDb } from "@/lib/db/client";
import { referralsOffered } from "@/lib/domain/referrals";
import { getBaseUrl } from "@/lib/request";
import { cardByReferralCode } from "@/lib/services/referrals";

/**
 * A member's invite link (APP-13). Opening it does nothing but remember the invite in
 * this browser and show the business's join page; the bonus is only applied when the
 * friend actually joins, and only if they're new there. The browser keeps the invite
 * for a while, so a friend who joins later with a tap at the counter still gets it.
 */
export async function GET(_request: Request, { params }: RouteContext<"/r/[code]">) {
  const { code } = await params;
  const base = await getBaseUrl();
  const db = await getDb();
  const found = await cardByReferralCode(db, code);
  // An unknown or mistyped link still leads somewhere useful: every program nearby.
  if (!found) return NextResponse.redirect(`${base}/app`, 302);

  const slug = encodeURIComponent(found.ctx.business.slug);
  const usable = referralsOffered(found.ctx.program) && !found.card.removedAt && !found.card.blockedAt;
  // The program stopped invites, or the inviter left: a plain join page, no promises.
  if (!usable) return NextResponse.redirect(`${base}/j/${slug}`, 302);

  const response = NextResponse.redirect(`${base}/j/${slug}?ref=${encodeURIComponent(found.card.referralCode)}`, 302);
  response.cookies.set(REFERRAL_COOKIE, found.card.referralCode, cookieOptions(REFERRAL_MAX_AGE));
  return response;
}
