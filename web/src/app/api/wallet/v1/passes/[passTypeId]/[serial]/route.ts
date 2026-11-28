import { requestBaseUrl } from "@/lib/api/http";
import { getDb } from "@/lib/db/client";
import { PKPASS_CONTENT_TYPE, buildApplePassForCard } from "@/lib/wallet/apple-pass";
import { applePassToken, cardForPass, isNotModified } from "@/lib/wallet/web-service";

type Context = { params: Promise<{ passTypeId: string; serial: string }> };

/** Wallet downloads the latest version of a pass here. */
export async function GET(request: Request, { params }: Context) {
  const { serial } = await params;
  const db = await getDb();
  const card = await cardForPass(db, serial, applePassToken(request));
  if (!card) return new Response(null, { status: 401 });

  if (isNotModified(request.headers.get("if-modified-since"), card.passUpdatedAt)) {
    return new Response(null, { status: 304 });
  }
  const pass = await buildApplePassForCard(db, card, requestBaseUrl(request), new Date());
  if (!pass) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(pass), {
    status: 200,
    headers: {
      "content-type": PKPASS_CONTENT_TYPE,
      "last-modified": card.passUpdatedAt.toUTCString(),
      "cache-control": "no-store",
    },
  });
}
