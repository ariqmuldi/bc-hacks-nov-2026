import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import { cardByAccessToken } from "@/lib/services/customer-view";
import { exportConsumerData } from "@/lib/services/privacy";
import { consumeRateLimit } from "@/lib/services/rate-limit";

/**
 * "Download my data" (SEC-13): everything stored about the person this card belongs
 * to, as a JSON file. Authorized by the card's access token, like the card page itself.
 */
export async function GET(_request: NextRequest, context: RouteContext<"/c/[token]/export">) {
  await connection();
  const { token } = await context.params;
  const db = await getDb();
  const found = await cardByAccessToken(db, token);
  if (!found) return NextResponse.json({ error: "Card not found." }, { status: 404 });

  const now = new Date();
  const limit = await consumeRateLimit(db, `export:${found.card.id}`, 10, 600, now);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many downloads. Try again in a few minutes." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const data = await exportConsumerData(db, found.card.consumerId, now);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="loop-my-data-${now.toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
