import "server-only";
import { eq } from "drizzle-orm";
import { PKPass } from "passkit-generator";
import type { DbOrTx } from "@/lib/db/client";
import { businesses, programs } from "@/lib/db/schema";
import type { Business, Card, Program } from "@/lib/db/schema";
import { hexToRgb } from "@/lib/domain/defaults";
import { rewardInSentence } from "@/lib/domain/message-text";
import { designForCard } from "@/lib/domain/vip-card";
import { availableRewards } from "@/lib/services/cards";
import { WEEKDAY_NAMES, formatClock } from "@/lib/time";
import { appleWalletConfig } from "./apple-config";
import type { AppleWalletConfig } from "./apple-config";

export const PKPASS_CONTENT_TYPE = "application/vnd.apple.pkpass";

/** Shown in the offer area until the card gets its first message. Constant on purpose. */
const NO_MESSAGE_YET = "Your card is ready.";

export type ApplePassInput = {
  business: Business;
  program: Program;
  card: Card;
  /** Earned, unused, unexpired rewards. */
  rewardsAvailable: number;
  /** Public origin of this deployment; Wallet calls back to it for updates. */
  baseUrl: string;
};

type PassField = {
  key: string;
  label?: string;
  value: string;
  changeMessage?: string;
  attributedValue?: string;
  textAlignment?: "PKTextAlignmentLeft" | "PKTextAlignmentCenter" | "PKTextAlignmentRight" | "PKTextAlignmentNatural";
  dataDetectorTypes?: Array<"PKDataDetectorTypePhoneNumber" | "PKDataDetectorTypeLink" | "PKDataDetectorTypeAddress">;
};

export type ApplePassFields = {
  header: PassField[];
  secondary: PassField[];
  auxiliary: PassField[];
  back: PassField[];
};

function rgb(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}

function hoursText(business: Business): string | null {
  if (!business.hours || business.hours.length !== 7) return null;
  return business.hours
    .map((day, index) =>
      day.opens && day.closes
        ? `${WEEKDAY_NAMES[index]}: ${formatClock(day.opens)} – ${formatClock(day.closes)}`
        : `${WEEKDAY_NAMES[index]}: Closed`,
    )
    .join("\n");
}

/**
 * The text on the pass. Only the `latest` field has a change message: when its value
 * changes, Wallet shows that value on the lock screen (PRD §10.1). Everything else,
 * including design and program edits, updates silently (DES-05).
 *
 * Reading a new business column or setting here? Add it to `PASS_PROFILE_FIELDS` or
 * `passSettingsChanged` in `domain/pass-profile.ts` so saving it refreshes passes.
 */
export function applePassFields(input: ApplePassInput): ApplePassFields {
  const { business, program, card, rewardsAvailable, baseUrl } = input;
  const rewardReady = rewardsAvailable > 0;
  const latest = card.currentMessage ?? NO_MESSAGE_YET;
  const cardUrl = `${baseUrl}/c/${card.accessToken}`;
  const appUrl = `${baseUrl}/app`;

  const back: PassField[] = [
    { key: "latest_full", label: "Latest", value: latest },
    {
      key: "how",
      label: "How it works",
      value: `${business.design.rewardLine}.\n\n${program.terms}`.trim(),
    },
    {
      key: "rewards",
      label: "Rewards ready",
      value: rewardReady
        ? `${rewardsAvailable} × ${program.rewardTitle}. Tap at the counter to use ${rewardsAvailable === 1 ? "it" : "one"}.`
        : `None yet. ${Math.max(0, program.stampsRequired - card.stamps)} more ${
            program.stampsRequired - card.stamps === 1 ? "stamp" : "stamps"
          } for a ${rewardInSentence(program.rewardTitle)}.`,
    },
  ];
  const hours = hoursText(business);
  if (hours) back.push({ key: "hours", label: "Hours", value: hours });
  if (business.address) {
    back.push({
      key: "address",
      label: "Find us",
      value: [business.address, business.city].filter(Boolean).join(", "),
      dataDetectorTypes: ["PKDataDetectorTypeAddress"],
    });
  }
  if (business.phone) {
    back.push({
      key: "phone",
      label: "Phone",
      value: business.phone,
      dataDetectorTypes: ["PKDataDetectorTypePhoneNumber"],
    });
  }
  back.push(
    {
      key: "messages",
      label: "Messages",
      value: `You'll get stamp and reward updates on this card, plus the occasional offer. Turn offers off anytime at ${cardUrl}`,
      attributedValue: `You'll get stamp and reward updates on this card, plus the occasional offer. <a href='${cardUrl}'>Turn offers off or manage your card</a>.`,
      dataDetectorTypes: ["PKDataDetectorTypeLink"],
    },
    {
      key: "app",
      label: "Find more rewards near you",
      value: `Get the Loop app: ${appUrl}`,
      attributedValue: `<a href='${appUrl}'>Get the Loop app</a> to see every loyalty program around you.`,
      dataDetectorTypes: ["PKDataDetectorTypeLink"],
    },
    { key: "member", label: "Card number", value: card.scanCode },
  );
  if (business.settings.showPoweredBy) {
    back.push({ key: "powered", label: "Powered by", value: "Loop" });
  }

  return {
    header: [
      {
        key: "stamps",
        label: "Stamps",
        value: `${card.stamps}/${program.stampsRequired}`,
        textAlignment: "PKTextAlignmentRight",
      },
    ],
    secondary: [
      {
        key: "reward",
        label: rewardReady ? "Reward ready" : "Reward",
        value: rewardReady && rewardsAvailable > 1 ? `${rewardsAvailable} × ${program.rewardTitle}` : program.rewardTitle,
      },
    ],
    auxiliary: [
      {
        key: "latest",
        label: "Latest",
        value: latest,
        changeMessage: "%@",
        textAlignment: "PKTextAlignmentRight",
      },
    ],
    back,
  };
}

/** Assembles and signs the pass. `images` are the PNG files to include (icon.png is required by Wallet). */
export function createApplePass(
  input: ApplePassInput,
  images: Record<string, Buffer>,
  config: AppleWalletConfig,
): PKPass {
  const { business, program, card, rewardsAvailable, baseUrl } = input;
  const design = designForCard(business, card);
  const pass = new PKPass(
    images,
    {
      wwdr: config.wwdrPem,
      signerCert: config.signerCertPem,
      signerKey: config.signerKeyPem,
      signerKeyPassphrase: config.signerKeyPassphrase,
    },
    {
      formatVersion: 1,
      passTypeIdentifier: config.passTypeId,
      teamIdentifier: config.teamId,
      serialNumber: card.serial,
      organizationName: business.name,
      description: `${business.name} ${program.name}`,
      logoText: business.name,
      backgroundColor: rgb(design.backgroundColor),
      foregroundColor: rgb(design.foregroundColor),
      labelColor: rgb(design.labelColor),
      webServiceURL: `${baseUrl}/api/wallet`,
      authenticationToken: card.walletAuthToken,
      sharingProhibited: true,
    },
  );
  pass.type = "storeCard";

  const fields = applePassFields(input);
  pass.headerFields.push(...fields.header);
  pass.secondaryFields.push(...fields.secondary);
  pass.auxiliaryFields.push(...fields.auxiliary);
  pass.backFields.push(...fields.back);

  pass.setBarcodes({
    format: "PKBarcodeFormatQR",
    message: card.scanCode,
    messageEncoding: "iso-8859-1",
    altText: card.scanCode,
  });

  if (business.latitude !== null && business.longitude !== null) {
    const remaining = Math.max(0, program.stampsRequired - card.stamps);
    pass.setLocations({
      latitude: business.latitude,
      longitude: business.longitude,
      relevantText:
        rewardsAvailable > 0
          ? `Your ${rewardInSentence(program.rewardTitle)} is ready at ${business.name}.`
          : `${remaining} more ${remaining === 1 ? "stamp" : "stamps"} for a ${rewardInSentence(program.rewardTitle)} at ${business.name}.`,
    });
  }
  return pass;
}

/**
 * The signed .pkpass for a card, or null when Apple Wallet signing isn't configured
 * (see apple-config.ts). Callers turn null into the documented "unavailable" answer.
 */
export async function buildApplePassForCard(
  db: DbOrTx,
  card: Card,
  baseUrl: string,
  now: Date,
): Promise<Buffer | null> {
  const config = appleWalletConfig();
  if (!config) return null;
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.id, card.businessId))
    .limit(1);
  if (!found) return null;
  const rewardsAvailable = (await availableRewards(db, card.id, now)).length;
  // Loaded on demand: the image renderer pulls in next/og, which only exists inside Next.
  const { renderPassImages } = await import("./pass-images");
  const images = await renderPassImages({
    design: designForCard(found.business, card),
    stamps: card.stamps,
    stampsRequired: found.program.stampsRequired,
    rewardTitle: found.program.rewardTitle,
    rewardsAvailable,
  });
  return createApplePass({ ...found, card, rewardsAvailable, baseUrl }, images, config).getAsBuffer();
}
