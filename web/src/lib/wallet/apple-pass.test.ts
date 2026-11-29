import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Business, Card, Program } from "@/lib/db/schema";
import { DEFAULT_HOURS, DEFAULT_SETTINGS, defaultDesign } from "@/lib/domain/defaults";
import type { AppleWalletConfig } from "./apple-config";
import { applePassFields, createApplePass } from "./apple-pass";
import type { ApplePassInput } from "./apple-pass";

// A 1x1 PNG. Real passes get their images from pass-images.tsx, which needs Next.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const NOW = new Date("2026-11-28T20:00:00.000Z");

const business: Business = {
  id: "biz_test",
  slug: "test-cafe",
  name: "Test Café",
  category: "coffee",
  tagline: "",
  description: "",
  address: "1 Test Street",
  city: "Vancouver, BC",
  latitude: 49.2664,
  longitude: -123.25,
  phone: "+1 604 555 0100",
  website: null,
  timezone: "America/Vancouver",
  hours: DEFAULT_HOURS,
  status: "live",
  verifiedAt: NOW,
  avgOrderValueCents: 675,
  design: { ...defaultDesign("Test Café", "coffee"), rewardLine: "Buy 9, get your 10th coffee free" },
  designVersion: 3,
  vipDesign: null,
  settings: DEFAULT_SETTINGS,
  isDemo: false,
  createdAt: NOW,
  updatedAt: NOW,
};

const program: Program = {
  id: "prg_test",
  businessId: business.id,
  name: "Coffee card",
  stampsRequired: 10,
  stampsPerVisit: 1,
  rewardTitle: "Free coffee",
  rewardDescription: "",
  rewardValueCents: 550,
  rewardCostCents: 120,
  welcomeStamps: 1,
  cooldownMinutes: 30,
  dailyMaxStamps: 4,
  rewardExpiryDays: 90,
  terms: "One stamp per visit with any purchase.",
  createdAt: NOW,
  updatedAt: NOW,
};

const card: Card = {
  id: "crd_test",
  businessId: business.id,
  programId: program.id,
  consumerId: "con_test",
  serial: "5b1f0f0e-1111-4222-8333-444455556666",
  scanCode: "LP-7K2M-9QXD",
  accessToken: "access-token-for-web-card",
  walletAuthToken: "wallet-auth-token-0123456789",
  stamps: 7,
  lifetimeStamps: 17,
  visitCount: 17,
  avgGapDays: 3,
  lastVisitAt: NOW,
  joinedAt: NOW,
  source: "tap",
  marketingOptIn: true,
  displayName: null,
  birthdayMonth: null,
  birthdayDay: null,
  phone: null,
  email: null,
  tags: [],
  notes: null,
  isVip: false,
  vipCardAt: null,
  blockedAt: null,
  removedAt: null,
  appleInstalledAt: null,
  googleSavedAt: null,
  currentMessage: "7/10. 3 more for a free coffee.",
  currentMessageAt: NOW,
  passUpdatedAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
};

const input: ApplePassInput = { business, program, card, rewardsAvailable: 0, baseUrl: "https://loop.test" };

describe("pass text", () => {
  it("puts a change message on the latest field only", () => {
    const fields = applePassFields(input);
    const all = [...fields.header, ...fields.secondary, ...fields.auxiliary, ...fields.back];
    const notifying = all.filter((field) => field.changeMessage);
    expect(notifying.map((field) => field.key)).toEqual(["latest"]);
    expect(notifying[0]).toMatchObject({ value: "7/10. 3 more for a free coffee.", changeMessage: "%@" });
    expect(fields.header).toEqual([expect.objectContaining({ key: "stamps", value: "7/10" })]);
    expect(fields.secondary).toEqual([expect.objectContaining({ key: "reward", label: "Reward", value: "Free coffee" })]);
  });

  it("leaves the notifying field alone when only the design or rules change", () => {
    const before = applePassFields(input).auxiliary[0].value;
    const redesigned = applePassFields({
      ...input,
      business: {
        ...business,
        name: "Renamed Café",
        design: { ...business.design, backgroundColor: "#000000", rewardLine: "New pitch" },
      },
      program: { ...program, rewardTitle: "Free latte", terms: "New terms" },
    });
    expect(redesigned.auxiliary[0].value).toBe(before);
    // A card that has never had a message gets a fixed placeholder, not design text.
    const fresh = applePassFields({ ...input, card: { ...card, currentMessage: null } });
    expect(fresh.auxiliary[0].value).toBe("Your card is ready.");
  });

  it("says when a reward is ready and links to the web card and the app", () => {
    const fields = applePassFields({ ...input, rewardsAvailable: 2 });
    expect(fields.secondary[0]).toMatchObject({ label: "Reward ready", value: "2 × Free coffee" });
    const back = Object.fromEntries(fields.back.map((field) => [field.key, field]));
    expect(back.messages.value).toContain("https://loop.test/c/access-token-for-web-card");
    expect(back.app.value).toContain("https://loop.test/app");
    expect(back.hours.value).toContain("Monday: 7:30 AM – 6:00 PM");
    expect(back.address.value).toBe("1 Test Street, Vancouver, BC");
    expect(back.phone.value).toBe("+1 604 555 0100");
    expect(back.powered.value).toBe("Loop");
  });

  // Saving the profile only refreshes passes for PASS_PROFILE_FIELDS (domain/pass-profile.ts).
  // These keep that list honest against what the pass actually prints.
  it("prints the listed profile fields and none of the others", () => {
    const base = JSON.stringify(applePassFields(input));
    const withBusiness = (patch: Partial<Business>) =>
      JSON.stringify(applePassFields({ ...input, business: { ...business, ...patch } }));
    const listed: Partial<Business>[] = [
      { hours: DEFAULT_HOURS.map((day, index) => (index === 1 ? { opens: null, closes: null } : day)) },
      { address: "2 Other Street" },
      { city: "Burnaby, BC" },
      { phone: "+1 604 555 0199" },
      { settings: { ...DEFAULT_SETTINGS, showPoweredBy: false } },
    ];
    for (const patch of listed) {
      expect(withBusiness(patch), Object.keys(patch)[0]).not.toBe(base);
    }
    const unlisted: Partial<Business>[] = [
      { tagline: "Best beans in town" },
      { description: "A small café." },
      { website: "https://cafe.test" },
      { category: "bakery" },
      { avgOrderValueCents: 999 },
      { settings: { ...DEFAULT_SETTINGS, marketingCapPerWeek: 0 } },
    ];
    for (const patch of unlisted) {
      expect(withBusiness(patch), Object.keys(patch)[0]).toBe(base);
    }
  });
});

function hasOpenssl(): boolean {
  try {
    execFileSync("openssl", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!hasOpenssl())("signed pass", () => {
  let dir: string;
  let config: AppleWalletConfig;

  beforeAll(() => {
    // A throwaway self-signed certificate. iOS would reject it; the structure is what we check.
    dir = mkdtempSync(path.join(tmpdir(), "loop-pass-"));
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
        "-keyout", path.join(dir, "key.pem"),
        "-out", path.join(dir, "cert.pem"),
        "-subj", "/CN=Pass Type ID: pass.com.loop.test/OU=TEAM123456/O=Loop Test",
      ],
      { stdio: "pipe" },
    );
    const cert = readFileSync(path.join(dir, "cert.pem"), "utf8");
    config = {
      passTypeId: "pass.com.loop.test",
      teamId: "TEAM123456",
      signerCertPem: cert,
      signerKeyPem: readFileSync(path.join(dir, "key.pem"), "utf8"),
      signerKeyPassphrase: undefined,
      wwdrPem: cert,
    };
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const images = { "icon.png": TINY_PNG, "icon@2x.png": TINY_PNG, "logo.png": TINY_PNG, "strip.png": TINY_PNG };

  it("contains pass.json, the images, a manifest with matching hashes, and a signature", () => {
    const files = createApplePass(input, images, config).getAsRaw();
    expect(Object.keys(files).sort()).toEqual(
      ["icon.png", "icon@2x.png", "logo.png", "manifest.json", "pass.json", "signature", "strip.png"].sort(),
    );
    const manifest = JSON.parse(files["manifest.json"].toString("utf8")) as Record<string, string>;
    for (const [name, content] of Object.entries(files)) {
      if (name === "manifest.json" || name === "signature") continue;
      expect(manifest[name], name).toBe(createHash("sha1").update(content).digest("hex"));
    }
    expect(files.signature.length).toBeGreaterThan(500);
  });

  it("signs the manifest with the pass certificate", () => {
    const files = createApplePass(input, images, config).getAsRaw();
    writeFileSync(path.join(dir, "manifest.json"), files["manifest.json"]);
    writeFileSync(path.join(dir, "signature"), files.signature);
    const output = execFileSync(
      "openssl",
      [
        "smime", "-verify", "-binary", "-inform", "DER", "-noverify",
        "-in", path.join(dir, "signature"),
        "-content", path.join(dir, "manifest.json"),
        "-out", path.join(dir, "verified.json"),
      ],
      { stdio: "pipe" },
    );
    expect(output).toBeDefined();
    expect(readFileSync(path.join(dir, "verified.json"))).toEqual(files["manifest.json"]);
    // A manifest that was changed after signing must not verify.
    writeFileSync(path.join(dir, "tampered.json"), Buffer.concat([files["manifest.json"], Buffer.from(" ")]));
    expect(() =>
      execFileSync(
        "openssl",
        [
          "smime", "-verify", "-binary", "-inform", "DER", "-noverify",
          "-in", path.join(dir, "signature"),
          "-content", path.join(dir, "tampered.json"),
          "-out", path.join(dir, "ignored.json"),
        ],
        { stdio: "pipe" },
      ),
    ).toThrow();
  });

  it("writes the fields Wallet needs to show, update and locate the card", () => {
    const files = createApplePass(input, images, config).getAsRaw();
    const pass = JSON.parse(files["pass.json"].toString("utf8")) as Record<string, unknown> & {
      storeCard: Record<string, Array<Record<string, unknown>>>;
      barcodes: Array<Record<string, unknown>>;
      locations: Array<Record<string, unknown>>;
    };
    expect(pass).toMatchObject({
      formatVersion: 1,
      passTypeIdentifier: "pass.com.loop.test",
      teamIdentifier: "TEAM123456",
      serialNumber: card.serial,
      organizationName: "Test Café",
      description: "Test Café Coffee card",
      webServiceURL: "https://loop.test/api/wallet",
      authenticationToken: card.walletAuthToken,
      backgroundColor: "rgb(31, 58, 46)",
      foregroundColor: "rgb(255, 255, 255)",
      sharingProhibited: true,
    });
    expect(pass.storeCard.headerFields[0]).toMatchObject({ key: "stamps", value: "7/10" });
    expect(pass.storeCard.auxiliaryFields[0]).toMatchObject({ key: "latest", changeMessage: "%@" });
    expect(pass.storeCard.backFields.map((field) => field.key)).toContain("app");
    expect(pass.barcodes[0]).toMatchObject({ format: "PKBarcodeFormatQR", message: "LP-7K2M-9QXD" });
    expect(pass.locations[0]).toMatchObject({ latitude: 49.2664, longitude: -123.25 });
    expect(String(pass.locations[0].relevantText)).toContain("3 more stamps for a free coffee");
  });

  it("draws a VIP card in the VIP colors, and a normal card in the normal ones", () => {
    const vipDesign = { ...business.design, backgroundColor: "#141414", foregroundColor: "#D4AF37" };
    const colors = (vipCardAt: Date | null) => {
      const files = createApplePass(
        { ...input, business: { ...business, vipDesign }, card: { ...card, vipCardAt } },
        images,
        config,
      ).getAsRaw();
      const pass = JSON.parse(files["pass.json"].toString("utf8")) as Record<string, unknown>;
      return [pass.backgroundColor, pass.foregroundColor];
    };
    expect(colors(NOW)).toEqual(["rgb(20, 20, 20)", "rgb(212, 175, 55)"]);
    expect(colors(null)).toEqual(["rgb(31, 58, 46)", "rgb(255, 255, 255)"]);
  });

  it("zips into a .pkpass", () => {
    const buffer = createApplePass(input, images, config).getAsBuffer();
    // Zip files start with "PK".
    expect(buffer.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(buffer.length).toBeGreaterThan(1500);
  });
});
