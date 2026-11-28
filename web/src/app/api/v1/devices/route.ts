import { z } from "zod";
import { ApiError, clientIp, ok, publicRoute, readJsonObject } from "@/lib/api/http";
import { registerDevice } from "@/lib/services/cards";
import { consumeRateLimit } from "@/lib/services/rate-limit";

const bodySchema = z.object({
  platform: z.enum(["ios", "android"]),
  appVersion: z.string().max(40).nullish(),
  pushToken: z.string().max(400).nullish(),
});

/** Registers an app install and returns its device token (shown once). */
export function POST(request: Request) {
  return publicRoute(request, async ({ db, now }) => {
    const parsed = bodySchema.safeParse(await readJsonObject(request));
    if (!parsed.success) throw new ApiError("invalid_request", 'Send a platform of "ios" or "android".');

    const limit = await consumeRateLimit(db, `api:devices:${clientIp(request)}`, 60, 600, now);
    if (!limit.allowed) {
      throw new ApiError("rate_limited", "Too many devices registered from this network. Try again later.", {
        "retry-after": String(limit.retryAfterSeconds),
      });
    }

    const device = await registerDevice(db, {
      platform: parsed.data.platform,
      appVersion: parsed.data.appVersion ?? null,
      pushToken: parsed.data.pushToken ?? null,
    });
    return ok({ deviceToken: device.deviceToken, consumerId: device.consumerId }, 201);
  });
}
