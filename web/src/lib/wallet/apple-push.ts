import "server-only";
import { and, eq } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { walletRegistrations } from "@/lib/db/schema";
import { apnsSend } from "@/lib/push/http2";
import { appleWalletConfig } from "./apple-config";

export type ApplePushStatus = "pushed" | "no_devices" | "not_configured" | "failed";

/**
 * Asks every iPhone holding this pass to fetch the latest version. The push itself is
 * empty; Wallet then calls our web service, downloads the pass, and shows a lock-screen
 * message if a field with a change message changed.
 *
 * Pass updates always go through production APNs, authenticated with the pass
 * certificate, with the pass type ID as the topic.
 */
export async function pushApplePassUpdate(db: DbOrTx, serial: string): Promise<ApplePushStatus> {
  const config = appleWalletConfig();
  if (!config) return "not_configured";
  const registrations = await db
    .select()
    .from(walletRegistrations)
    .where(and(eq(walletRegistrations.serial, serial), eq(walletRegistrations.passTypeId, config.passTypeId)));
  if (registrations.length === 0) return "no_devices";

  const responses = await apnsSend(
    "https://api.push.apple.com",
    { cert: config.signerCertPem, key: config.signerKeyPem, passphrase: config.signerKeyPassphrase },
    registrations.map((registration) => ({
      path: `/3/device/${registration.pushToken}`,
      headers: { "apns-topic": config.passTypeId, "apns-push-type": "background", "apns-priority": "5" },
      body: "{}",
    })),
  );

  let delivered = 0;
  for (const [index, response] of responses.entries()) {
    if (response.status === 200) {
      delivered += 1;
    } else if (response.status === 410) {
      // The pass was deleted from that device; stop pushing to it.
      await db.delete(walletRegistrations).where(eq(walletRegistrations.id, registrations[index].id));
    } else {
      console.error("[loop] Apple Wallet push rejected", response.status, response.body);
    }
  }
  return delivered > 0 ? "pushed" : "failed";
}
