import "server-only";
import { createSign } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { businesses, devices } from "@/lib/db/schema";
import { envBase64 } from "@/lib/env";
import { apnsSend } from "./http2";

export type AppPushStatus = "pushed" | "no_devices" | "not_configured" | "failed";

type ApnsConfig = { keyId: string; teamId: string; keyPem: string; bundleId: string; production: boolean };

/** Push settings for the Loop iOS app (an APNs auth key), or null when not configured. */
export function appPushConfig(): ApnsConfig | null {
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APNS_TEAM_ID;
  const keyPem = envBase64("APNS_KEY_P8_BASE64");
  if (!keyId || !teamId || !keyPem) return null;
  return {
    keyId,
    teamId,
    keyPem,
    bundleId: process.env.APNS_BUNDLE_ID ?? "com.loop.app",
    production: process.env.APNS_ENV === "production",
  };
}

let cachedJwt: { token: string; issuedAt: number } | null = null;

/** APNs provider token (ES256 JWT). Apple accepts one for up to an hour; we refresh every 40 minutes. */
function providerToken(config: ApnsConfig): string {
  const now = Math.floor(Date.now() / 1000);
  if (cachedJwt && now - cachedJwt.issuedAt < 40 * 60) return cachedJwt.token;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "ES256", kid: config.keyId })}.${encode({ iss: config.teamId, iat: now })}`;
  const signature = createSign("SHA256")
    .update(unsigned)
    .sign({ key: config.keyPem, dsaEncoding: "ieee-p1363" })
    .toString("base64url");
  cachedJwt = { token: `${unsigned}.${signature}`, issuedAt: now };
  return cachedJwt.token;
}

/** Sends a visible notification to every iPhone where this consumer has the Loop app with push on. */
export async function sendAppPush(
  db: DbOrTx,
  consumerId: string,
  payload: { cardId: string; businessId: string; body: string },
): Promise<AppPushStatus> {
  const config = appPushConfig();
  if (!config) return "not_configured";
  const targets = await db
    .select({ id: devices.id, pushToken: devices.pushToken })
    .from(devices)
    .where(and(eq(devices.consumerId, consumerId), eq(devices.platform, "ios"), isNotNull(devices.pushToken)));
  if (targets.length === 0) return "no_devices";
  const [business] = await db
    .select({ name: businesses.name })
    .from(businesses)
    .where(eq(businesses.id, payload.businessId))
    .limit(1);

  // Documented in docs/api.md ("Push notifications"). The app opens `link` when the
  // notification is tapped.
  const body = JSON.stringify({
    aps: { alert: { title: business?.name ?? "Loop", body: payload.body }, sound: "default" },
    link: `loop://card/${payload.cardId}`,
    cardId: payload.cardId,
    businessId: payload.businessId,
  });
  const responses = await apnsSend(
    config.production ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com",
    {},
    targets.map((target) => ({
      path: `/3/device/${target.pushToken}`,
      headers: {
        authorization: `bearer ${providerToken(config)}`,
        "apns-topic": config.bundleId,
        "apns-push-type": "alert",
        "apns-priority": "10",
      },
      body,
    })),
  );

  let delivered = 0;
  for (const [index, response] of responses.entries()) {
    if (response.status === 200) delivered += 1;
    else if (response.status === 410 || response.body.includes("BadDeviceToken")) {
      await db.update(devices).set({ pushToken: null }).where(eq(devices.id, targets[index].id));
    } else {
      console.error("[loop] app push rejected", response.status, response.body);
    }
  }
  return delivered > 0 ? "pushed" : "failed";
}
