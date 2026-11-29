import { eq } from "drizzle-orm";
import { apiError, requestBaseUrl } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { businesses, cards } from "@/lib/db/schema";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { PKPASS_CONTENT_TYPE, buildApplePassForCard } from "@/lib/wallet/apple-pass";

type Context = { params: Promise<{ token: string }> };

/** True when a browser is navigating here (a tap on the button), rather than a script fetching the file. */
function isPageNavigation(request: Request): boolean {
  return request.headers.get("sec-fetch-dest") === "document" || (request.headers.get("accept") ?? "").includes("text/html");
}

/**
 * The pass behind the "Add to Apple Wallet" button on the web card. The token is the
 * card's access token (the secret in its /c/<token> link).
 *
 * A browser that gets a pass back shows the Add sheet and stays on its page. Anything
 * else would replace that page, so when no pass can be made (signing isn't set up, or
 * building it failed) a browser is sent on to the customer's web card, which holds
 * the same card and lets them try again. Scripts get the documented error instead:
 * 404 `wallet_passes_unavailable` when signing isn't configured, 500 when it broke.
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

  let pass: Buffer | null = null;
  let broke = false;
  if (isAppleWalletConfigured()) {
    try {
      pass = await buildApplePassForCard(db, found.card, requestBaseUrl(request), new Date());
    } catch (error) {
      broke = true;
      console.error("[loop] Apple Wallet pass could not be built", error);
    }
  }

  if (!pass) {
    if (isPageNavigation(request)) {
      return new Response(null, {
        status: 303,
        headers: { location: `/c/${encodeURIComponent(token)}?pass=failed`, "cache-control": "no-store" },
      });
    }
    return broke
      ? apiError("server_error", "The pass couldn't be created. Try again in a moment.")
      : apiError("wallet_passes_unavailable", "Apple Wallet passes aren't set up on this server.");
  }

  return new Response(new Uint8Array(pass), {
    status: 200,
    headers: {
      "content-type": PKPASS_CONTENT_TYPE,
      "content-disposition": `attachment; filename="${found.slug}.pkpass"`,
      "cache-control": "no-store",
    },
  });
}
