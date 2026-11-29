import { loadMessages } from "@/lib/api/data";
import { ApiError, authedRoute, ok } from "@/lib/api/http";
import { triggerNearbyPromotion } from "@/lib/services/nearby";
import { consumeRateLimit } from "@/lib/services/rate-limit";

type Context = { params: Promise<{ id: string }> };

/**
 * The app walked into one of this promotion's spots. The request carries no location, only
 * which promotion fired. Answers the message to show, or `null` with the reason not to.
 */
export function POST(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const limit = await consumeRateLimit(db, `api:nearby:${caller.deviceId}`, 30, 60, now);
    if (!limit.allowed) {
      throw new ApiError("rate_limited", "Too many nearby alerts. Wait a moment and try again.", {
        "retry-after": String(limit.retryAfterSeconds),
      });
    }

    const result = await triggerNearbyPromotion(db, { campaignId: id, consumerId: caller.consumerId, now });
    if (result.status === "not_found") throw new ApiError("not_found", "That promotion doesn't exist.");
    if (result.status === "suppressed") return ok({ message: null, reason: result.reason });

    const [message] = await loadMessages(db, { cardIds: [result.message.cardId], ids: [result.message.id], limit: 1 });
    return ok({ message: message ?? null, reason: null });
  });
}
