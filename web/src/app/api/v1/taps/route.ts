import { z } from "zod";
import { ApiError, authedRoute, ok, readJsonObject } from "@/lib/api/http";
import { serializeOptions } from "@/lib/api/request";
import { handleTap } from "@/lib/api/taps";
import { consumeRateLimit } from "@/lib/services/rate-limit";

const bodySchema = z.object({ url: z.string().min(1).max(2000) });

/**
 * Handles a Loop tap link (NFC tag or counter QR) inside the app. A tap that is
 * turned down for a business reason still answers 200 with the matching outcome.
 */
export function POST(request: Request) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const parsed = bodySchema.safeParse(await readJsonObject(request));
    if (!parsed.success) throw new ApiError("invalid_request", "Send the tap link as url.");

    const limit = await consumeRateLimit(db, `api:taps:${caller.deviceId}`, 30, 60, now);
    if (!limit.allowed) {
      throw new ApiError("rate_limited", "Too many taps. Wait a moment and try again.", {
        "retry-after": String(limit.retryAfterSeconds),
      });
    }

    const result = await handleTap({ db, caller, now, options: serializeOptions(request, now) }, parsed.data.url);
    return ok({ result });
  });
}
