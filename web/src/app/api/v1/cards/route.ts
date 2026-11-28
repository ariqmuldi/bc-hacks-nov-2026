import { loadCards } from "@/lib/api/data";
import { authedRoute, ok } from "@/lib/api/http";
import { serializeOptions } from "@/lib/api/request";

/** The caller's cards: reward-ready first, then closest to a reward. */
export function GET(request: Request) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const cards = await loadCards(db, caller, serializeOptions(request, now));
    return ok({ cards });
  });
}
