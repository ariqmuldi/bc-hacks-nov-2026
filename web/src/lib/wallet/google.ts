import "server-only";
import { createSign } from "node:crypto";
import { eq } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { businesses, cards, programs } from "@/lib/db/schema";
import type { CardDesign } from "@/lib/db/json-types";
import type { Business, Card, Program } from "@/lib/db/schema";
import { designForCard, showsVipCard } from "@/lib/domain/vip-card";
import { envBase64 } from "@/lib/env";

export type GoogleWalletStatus = "updated" | "no_object" | "not_configured" | "failed";

type ServiceAccount = { client_email: string; private_key: string };
type GoogleWalletConfig = { issuerId: string; account: ServiceAccount };

/** Google Wallet issuer settings, or null when not configured. */
export function googleWalletConfig(): GoogleWalletConfig | null {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID;
  const json = envBase64("GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64");
  if (!issuerId || !json) return null;
  try {
    const account = JSON.parse(json) as Partial<ServiceAccount>;
    if (!account.client_email || !account.private_key) return null;
    return { issuerId, account: { client_email: account.client_email, private_key: account.private_key } };
  } catch {
    return null;
  }
}

export function isGoogleWalletConfigured(): boolean {
  return googleWalletConfig() !== null;
}

function signJwt(account: ServiceAccount, claims: Record<string, unknown>): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key).toString("base64url");
  return `${unsigned}.${signature}`;
}

/** Google Wallet ids may only contain letters, digits, dots, underscores and hyphens. */
function safeId(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, "_");
}

/**
 * One loyalty class per business, kept for the life of the business. Saved objects
 * point at their class and can't safely be moved to another one, so design changes
 * update this class in place (see syncGoogleWalletClass) instead of minting a new id.
 */
function classId(config: GoogleWalletConfig, business: Business): string {
  return `${config.issuerId}.${safeId(`loop_${business.id}`)}`;
}

function objectId(config: GoogleWalletConfig, card: Card): string {
  return `${config.issuerId}.${safeId(card.serial)}`;
}

/** Google only takes PNG and JPEG images, so other banner uploads are left off the class. */
export function hasGoogleHeroImage(design: CardDesign): boolean {
  return /^data:image\/(?:png|jpeg);base64,/.test(design.heroDataUrl ?? "");
}

// Business columns read here must be listed in `PASS_PROFILE_FIELDS` (domain/pass-profile.ts).
function loyaltyClass(config: GoogleWalletConfig, business: Business, program: Program, baseUrl: string) {
  // Google caches images by URL, so the design version in the query makes it fetch the new one.
  const image = (file: string) => `${baseUrl}/api/public/businesses/${business.id}/${file}?v=${business.designVersion}`;
  return {
    id: classId(config, business),
    issuerName: business.name,
    programName: business.design.programName,
    programLogo: {
      sourceUri: { uri: image("logo.png") },
      contentDescription: { defaultValue: { language: "en", value: `${business.name} logo` } },
    },
    ...(hasGoogleHeroImage(business.design)
      ? {
          heroImage: {
            sourceUri: { uri: image("hero.png") },
            contentDescription: { defaultValue: { language: "en", value: `${business.name} banner` } },
          },
        }
      : {}),
    hexBackgroundColor: business.design.backgroundColor,
    reviewStatus: "UNDER_REVIEW",
    countryCode: "CA",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    textModulesData: [
      { id: "reward", header: "Reward", body: business.design.rewardLine },
      { id: "terms", header: "Terms", body: program.terms },
    ],
    linksModuleData: {
      uris: [{ id: "app", uri: `${baseUrl}/app`, description: "Find more rewards near you: get the Loop app" }],
    },
  };
}

/**
 * A VIP card's own banner. Colors, logo and title live on the class, which all of a
 * business's cards share, so a VIP card can only differ from the others by its banner.
 * Normal cards get nothing here: a banner on the card would override the class's, and
 * a later change to the business's banner would no longer reach it.
 */
function cardHeroImage(business: Business, card: Card, baseUrl: string) {
  if (!showsVipCard(business, card)) return {};
  const design = designForCard(business, card);
  if (!hasGoogleHeroImage(design)) return {};
  return {
    heroImage: {
      sourceUri: { uri: `${baseUrl}/api/public/businesses/${business.id}/hero.png?v=${business.designVersion}&tier=vip` },
      contentDescription: { defaultValue: { language: "en", value: `${business.name} banner` } },
    },
  };
}

function publicOrigin(): string | null {
  return process.env.APP_URL?.replace(/\/+$/, "") || null;
}

function loyaltyObject(
  config: GoogleWalletConfig,
  business: Business,
  program: Program,
  card: Card,
  rewardsAvailable: number,
  baseUrl: string,
) {
  return {
    id: objectId(config, card),
    ...cardHeroImage(business, card, baseUrl),
    classId: classId(config, business),
    state: card.removedAt ? "INACTIVE" : "ACTIVE",
    accountId: card.scanCode,
    accountName: card.displayName ?? "Member",
    loyaltyPoints: {
      label: "Stamps",
      balance: { string: `${card.stamps}/${program.stampsRequired}` },
    },
    secondaryLoyaltyPoints: {
      label: "Rewards ready",
      balance: { int: rewardsAvailable },
    },
    barcode: { type: "QR_CODE", value: card.scanCode, alternateText: card.scanCode },
    textModulesData: card.currentMessage ? [{ id: "latest", header: "Latest", body: card.currentMessage }] : [],
    linksModuleData: {
      uris: [{ id: "card", uri: `${baseUrl}/c/${card.accessToken}`, description: "Open your card" }],
    },
  };
}

/** A "Save to Google Wallet" link for this card, or null when Google Wallet isn't configured (PASS-01). */
export function googleSaveUrl(
  business: Business,
  program: Program,
  card: Card,
  rewardsAvailable: number,
  baseUrl: string,
): string | null {
  const config = googleWalletConfig();
  if (!config) return null;
  const token = signJwt(config.account, {
    iss: config.account.client_email,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [new URL(baseUrl).origin],
    payload: {
      loyaltyClasses: [loyaltyClass(config, business, program, baseUrl)],
      loyaltyObjects: [loyaltyObject(config, business, program, card, rewardsAvailable, baseUrl)],
    },
  });
  return `https://pay.google.com/gp/v/save/${token}`;
}

let cachedAccess: { token: string; expiresAt: number } | null = null;

/** Forgets the cached OAuth token, so each test starts from a clean slate. */
export function resetGoogleWalletTokenCache(): void {
  cachedAccess = null;
}

const API = "https://walletobjects.googleapis.com/walletobjects/v1";

async function accessToken(config: GoogleWalletConfig): Promise<string> {
  if (cachedAccess && cachedAccess.expiresAt > Date.now() + 60_000) return cachedAccess.token;
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt(config.account, {
    iss: config.account.client_email,
    scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`Google token request failed: ${response.status}`);
  const data = (await response.json()) as { access_token: string; expires_in: number };
  cachedAccess = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return cachedAccess.token;
}

/**
 * Updates the saved Google Wallet pass and, when there's a message, adds it with a
 * notification. Google limits how many notifying messages a pass may get per day,
 * so this is only called for real customer-facing changes.
 */
export async function syncGoogleWalletObject(
  db: DbOrTx,
  card: Card,
  messageBody: string | null,
): Promise<GoogleWalletStatus> {
  const config = googleWalletConfig();
  if (!config) return "not_configured";
  if (!card.googleSavedAt) return "no_object";
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .innerJoin(programs, eq(programs.id, cards.programId))
    .where(eq(cards.id, card.id))
    .limit(1);
  if (!found) return "failed";

  const token = await accessToken(config);
  const id = objectId(config, card);
  const api = `${API}/loyaltyObject`;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const patch = await fetch(`${api}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      loyaltyPoints: { label: "Stamps", balance: { string: `${card.stamps}/${found.program.stampsRequired}` } },
      textModulesData: card.currentMessage ? [{ id: "latest", header: "Latest", body: card.currentMessage }] : [],
      // Delivery can run outside a request, so the public origin comes from APP_URL. Google
      // only loads images from a public URL, so without it there's no banner to point at.
      ...(publicOrigin() ? cardHeroImage(found.business, card, publicOrigin() ?? "") : {}),
    }),
  });
  if (patch.status === 404) return "no_object";
  if (!patch.ok) return "failed";
  if (messageBody) {
    const added = await fetch(`${api}/${encodeURIComponent(id)}/addMessage`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        message: {
          header: found.business.name,
          body: messageBody,
          messageType: "TEXT_AND_NOTIFY",
        },
      }),
    });
    if (!added.ok) return "failed";
  }
  return "updated";
}

export type GoogleClassStatus = "updated" | "no_class" | "not_configured" | "failed";

/**
 * Sends the business's current design, name and program terms to its Google Wallet
 * loyalty class. Every saved card of the business takes its colors, logo, banner,
 * title and reward line from that class, so this runs once per business when any of
 * them change. It never adds a message, so nobody gets a notification.
 *
 * If the class doesn't exist yet, no customer has saved the card. The first save
 * creates it from the current design, so there's nothing to do.
 */
export async function syncGoogleWalletClass(
  db: DbOrTx,
  businessId: string,
  baseUrl: string,
): Promise<GoogleClassStatus> {
  const config = googleWalletConfig();
  if (!config) return "not_configured";
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.id, businessId))
    .limit(1);
  if (!found) return "failed";

  const body = loyaltyClass(config, found.business, found.program, baseUrl);
  const token = await accessToken(config);
  // PUT replaces the whole class, so a banner the business removed goes away here too.
  const response = await fetch(`${API}/loyaltyClass/${encodeURIComponent(body.id)}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 404) return "no_class";
  return response.ok ? "updated" : "failed";
}
