import { requireOwnCard } from "@/lib/api/data";
import { ApiError, authedRoute, requestBaseUrl } from "@/lib/api/http";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { PKPASS_CONTENT_TYPE, buildApplePassForCard } from "@/lib/wallet/apple-pass";

type Context = { params: Promise<{ id: string }> };

/** The signed Apple Wallet pass for the caller's card, ready for PKAddPassesViewController. */
export function GET(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const card = await requireOwnCard(db, caller, id);
    if (!isAppleWalletConfigured()) {
      throw new ApiError("wallet_passes_unavailable", "Apple Wallet passes aren't set up on this server.");
    }
    const pass = await buildApplePassForCard(db, card, requestBaseUrl(request), now);
    if (!pass) throw new ApiError("wallet_passes_unavailable", "Apple Wallet passes aren't set up on this server.");
    return new Response(new Uint8Array(pass), {
      status: 200,
      headers: {
        "content-type": PKPASS_CONTENT_TYPE,
        "content-disposition": 'attachment; filename="loop-card.pkpass"',
        "cache-control": "no-store",
      },
    });
  });
}
