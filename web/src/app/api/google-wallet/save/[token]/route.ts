import { eq } from "drizzle-orm";
import { apiError, requestBaseUrl } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { businesses, cards, programs } from "@/lib/db/schema";
import { availableRewards } from "@/lib/services/cards";
import { googleSaveUrl, isGoogleWalletConfigured } from "@/lib/wallet/google";

type Context = { params: Promise<{ token: string }> };

/**
 * Behind the "Add to Google Wallet" button on the web card: notes that the customer
 * chose to save the card, then sends them to Google's save page. Answers 404 with
 * `wallet_passes_unavailable` when Google Wallet isn't configured.
 */
export async function GET(request: Request, { params }: Context) {
  const { token } = await params;
  const db = await getDb();
  const [found] = await db
    .select({ card: cards, business: businesses, program: programs })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .innerJoin(programs, eq(programs.id, cards.programId))
    .where(eq(cards.accessToken, token))
    .limit(1);
  if (!found) return apiError("not_found", "That card doesn't exist.");
  if (!isGoogleWalletConfigured()) {
    return apiError("wallet_passes_unavailable", "Google Wallet isn't set up on this server.");
  }
  const now = new Date();
  const rewardsAvailable = (await availableRewards(db, found.card.id, now)).length;
  const url = googleSaveUrl(found.business, found.program, found.card, rewardsAvailable, requestBaseUrl(request));
  if (!url) return apiError("wallet_passes_unavailable", "Google Wallet isn't set up on this server.");
  // Google doesn't tell us whether the save was completed, so this records the intent.
  await db.update(cards).set({ googleSavedAt: found.card.googleSavedAt ?? now, updatedAt: now }).where(eq(cards.id, found.card.id));
  return Response.redirect(url, 302);
}
