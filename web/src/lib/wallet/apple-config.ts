import "server-only";
import { envBase64 } from "@/lib/env";

export type AppleWalletConfig = {
  passTypeId: string;
  teamId: string;
  /** Pass Type ID certificate, PEM. */
  signerCertPem: string;
  /** Its private key, PEM. */
  signerKeyPem: string;
  signerKeyPassphrase: string | undefined;
  /** Apple Worldwide Developer Relations intermediate certificate (G4), PEM. */
  wwdrPem: string;
};

/**
 * Apple Wallet signing settings, or null when they aren't configured. Without them
 * the app still works: customers get the web card and the in-app card instead of a
 * Wallet pass, and the UI says so. See web/README.md for how to create the certificate.
 */
export function appleWalletConfig(): AppleWalletConfig | null {
  const passTypeId = process.env.APPLE_PASS_TYPE_ID;
  const teamId = process.env.APPLE_TEAM_ID;
  const signerCertPem = envBase64("APPLE_PASS_CERT_PEM_BASE64");
  const signerKeyPem = envBase64("APPLE_PASS_KEY_PEM_BASE64");
  const wwdrPem = envBase64("APPLE_WWDR_PEM_BASE64");
  if (!passTypeId || !teamId || !signerCertPem || !signerKeyPem || !wwdrPem) return null;
  return {
    passTypeId,
    teamId,
    signerCertPem,
    signerKeyPem,
    signerKeyPassphrase: process.env.APPLE_PASS_KEY_PASSPHRASE || undefined,
    wwdrPem,
  };
}

export function isAppleWalletConfigured(): boolean {
  return appleWalletConfig() !== null;
}
