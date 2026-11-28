import { eq } from "drizzle-orm";
import { apiError, requestBaseUrl } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { businesses, cards } from "@/lib/db/schema";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { PKPASS_CONTENT_TYPE, buildApplePassForCard } from "@/lib/wallet/apple-pass";

type Context = { params: Promise<{ token: string }> };

/**
 * The pass behind the "Add to Apple Wallet" button on the web card. The token is the
 * card's access token (the secret in its /c/<token> link). Answers 404 with the
 * `wallet_passes_unavailable` code when signing isn't configured, so pages can check
 * `isAppleWalletConfigured()` and hide the button instead of linking here.
 */
export async function GET(request: Request, { params }: Context) {
  const { token } = await params;
  const db = await getDb();
  const [found] = await db
    .select({ card: cards, slug: businesses.slug })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .where(eq(cards.accessToken, token))
    .limit(1);
  if (!found) return apiError("not_found", "That card doesn't exist.");
  if (!isAppleWalletConfigured()) {
    return apiError("wallet_passes_unavailable", "Apple Wallet passes aren't set up on this server.");
  }
  const pass = await buildApplePassForCard(db, found.card, requestBaseUrl(request), new Date());
  if (!pass) return apiError("wallet_passes_unavailable", "Apple Wallet passes aren't set up on this server.");
  return new Response(new Uint8Array(pass), {
    status: 200,
    headers: {
      "content-type": PKPASS_CONTENT_TYPE,
      "content-disposition": `attachment; filename="${found.slug}.pkpass"`,
      "cache-control": "no-store",
    },
  });
}
