import { eq } from "drizzle-orm";
import { z } from "zod";
import { ApiError, authedRoute, ok, readJsonObject } from "@/lib/api/http";
import { devices } from "@/lib/db/schema";

const bodySchema = z.object({ pushToken: z.string().min(1).max(400).nullable() });

/** Stores or clears the APNs token for the calling device. */
export function PATCH(request: Request) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const parsed = bodySchema.safeParse(await readJsonObject(request));
    if (!parsed.success) throw new ApiError("invalid_request", "Send pushToken as a string or null.");
    await db
      .update(devices)
      .set({ pushToken: parsed.data.pushToken, lastSeenAt: now })
      .where(eq(devices.id, caller.deviceId));
    return ok({ ok: true });
  });
}
