import { and, eq, isNull } from "drizzle-orm";
import { loadMessages } from "@/lib/api/data";
import { ApiError, authedRoute, ok } from "@/lib/api/http";
import { cards } from "@/lib/db/schema";

/** Messages across the caller's cards, newest first. `since` returns only strictly newer ones. */
export function GET(request: Request) {
  return authedRoute(request, async ({ db, caller }) => {
    const sinceParam = new URL(request.url).searchParams.get("since");
    let since: Date | null = null;
    if (sinceParam) {
      since = new Date(sinceParam);
      if (Number.isNaN(since.getTime())) throw new ApiError("invalid_request", "since must be an ISO 8601 date.");
    }
    const mine = await db
      .select({ id: cards.id })
      .from(cards)
      .where(and(eq(cards.consumerId, caller.consumerId), isNull(cards.removedAt)));
    const messages = await loadMessages(db, { cardIds: mine.map((card) => card.id), since, limit: 100 });
    return ok({ messages });
  });
}
