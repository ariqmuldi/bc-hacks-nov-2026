import { z } from "zod";
import { ApiError, authedRoute, ok, readJsonObject } from "@/lib/api/http";
import { serializeOptions } from "@/lib/api/request";
import { completeTap } from "@/lib/api/taps";

const bodySchema = z.object({
  tapSession: z.string().min(1).max(200),
  action: z.enum(["redeem", "stamp"]),
});

/** Finishes a tap that answered `reward_available`: use the reward now, or save it and stamp. */
export function POST(request: Request) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const parsed = bodySchema.safeParse(await readJsonObject(request));
    if (!parsed.success) {
      throw new ApiError("invalid_request", 'Send tapSession and an action of "redeem" or "stamp".');
    }
    const result = await completeTap(
      { db, caller, now, options: serializeOptions(request, now) },
      parsed.data.tapSession,
      parsed.data.action,
    );
    return ok({ result });
  });
}
