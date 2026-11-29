import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, users } from "@/lib/db/schema";
import { defaultDesign } from "@/lib/domain/defaults";
import { createBusiness } from "@/lib/services/businesses";
import { joinProgram, loadProgramContext, registerDevice } from "@/lib/services/cards";
import { createTestDb } from "@/test/db";
import { isAppleWalletConfigured } from "./apple-config";
import { buildApplePassForCard } from "./apple-pass";
import { renderLogoPng, renderPassImages } from "./pass-images";

const NOW = new Date("2026-11-18T20:00:00.000Z");
const isPng = (buffer: Buffer) => buffer.subarray(1, 4).toString("latin1") === "PNG";

function hasOpenssl(): boolean {
  try {
    execFileSync("openssl", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

describe("pass images", () => {
  it("draws every image Wallet expects, for both card states", async () => {
    const design = defaultDesign("The Library Café", "coffee");
    const base = { design, stamps: 7, stampsRequired: 10, rewardTitle: "Free coffee" };
    const progress = await renderPassImages({ ...base, rewardsAvailable: 0 });
    expect(Object.keys(progress).sort()).toEqual([
      "icon.png",
      "icon@2x.png",
      "icon@3x.png",
      "logo.png",
      "logo@2x.png",
      "strip.png",
      "strip@2x.png",
      "strip@3x.png",
    ]);
    expect(Object.values(progress).every(isPng)).toBe(true);
    const ready = await renderPassImages({ ...base, rewardsAvailable: 1 });
    expect(ready["strip.png"].equals(progress["strip.png"])).toBe(false);
    // Same inputs reuse the same rendered images.
    expect(await renderPassImages({ ...base, rewardsAvailable: 0 })).toBe(progress);
    expect(isPng(await renderLogoPng(design, 64))).toBe(true);
  });
});

describe.skipIf(!hasOpenssl())("pass for a card", () => {
  const ENV_KEYS = [
    "APPLE_PASS_TYPE_ID",
    "APPLE_TEAM_ID",
    "APPLE_PASS_CERT_PEM_BASE64",
    "APPLE_PASS_KEY_PEM_BASE64",
    "APPLE_WWDR_PEM_BASE64",
  ];
  let db: Db;
  let dir: string;

  beforeAll(async () => {
    db = await createTestDb();
    dir = mkdtempSync(path.join(tmpdir(), "loop-pipeline-"));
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
  });

  afterAll(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("returns null without certificates and a signed .pkpass with them", async () => {
    await db.insert(users).values({ id: "usr_pass", email: "pass@example.com", name: "Owner", passwordHash: "x" });
    const business = await createBusiness(db, {
      ownerUserId: "usr_pass",
      name: "Pipeline Café",
      category: "coffee",
      address: "1 Test Street",
      city: "Vancouver, BC",
      latitude: 49.2664,
      longitude: -123.25,
      now: NOW,
    });
    await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, business.id));
    const ctx = await loadProgramContext(db, business.id);
    if (!ctx) throw new Error("missing context");
    const { consumerId } = await registerDevice(db, { platform: "web" });
    const { card } = await joinProgram(db, {
      ctx,
      consumerId,
      source: "tap",
      isVisit: true,
      marketingOptIn: true,
      now: NOW,
    });

    expect(isAppleWalletConfigured()).toBe(false);
    expect(await buildApplePassForCard(db, card, "https://loop.test", NOW)).toBeNull();

    const cert = readFileSync(path.join(dir, "cert.pem"));
    process.env.APPLE_PASS_TYPE_ID = "pass.com.loop.test";
    process.env.APPLE_TEAM_ID = "TEAM123456";
    process.env.APPLE_PASS_CERT_PEM_BASE64 = cert.toString("base64");
    process.env.APPLE_PASS_KEY_PEM_BASE64 = readFileSync(path.join(dir, "key.pem")).toString("base64");
    process.env.APPLE_WWDR_PEM_BASE64 = cert.toString("base64");

    expect(isAppleWalletConfigured()).toBe(true);
    const pass = await buildApplePassForCard(db, card, "https://loop.test", NOW);
    expect(pass?.subarray(0, 2).toString("latin1")).toBe("PK");
    // Eight images plus pass.json, the manifest and the signature.
    expect(pass?.length ?? 0).toBeGreaterThan(20_000);
  });
});
