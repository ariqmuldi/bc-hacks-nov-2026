import { generateKeyPairSync } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/lib/auth/dal";
import type { Db } from "@/lib/db/client";
import { businesses, cards, programs, users } from "@/lib/db/schema";
import type { Business, Card, Program } from "@/lib/db/schema";
import { DEFAULT_HOURS } from "@/lib/domain/defaults";
import {
  createBusiness,
  publishDesign,
  updateBusinessProfile,
  updateProgram,
  walletCardCounts,
} from "@/lib/services/businesses";
import type { ProgramInput } from "@/lib/services/businesses";
import { joinProgram, loadProgramContext, registerDevice } from "@/lib/services/cards";
import { createTestDb } from "@/test/db";
import { resetGoogleWalletTokenCache, syncGoogleWalletClass, syncGoogleWalletObject } from "./google";

const actor: Actor = { type: "user", id: "usr_google", name: "Test Owner" };
const NOW = new Date("2026-11-18T20:00:00.000Z");
const BASE_URL = "https://loop.example";
const ISSUER = "3388000000012345";
const API = "https://walletobjects.googleapis.com/walletobjects/v1";
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";

type Call = { url: string; method: string; body: unknown };

let db: Db;
let business: Business;
let program: Program;
let googleCard: Card;
let appleCard: Card;
let calls: Call[];
let classStatus: number;

const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const method = init?.method ?? "GET";
  const raw = typeof init?.body === "string" ? init.body : null;
  calls.push({ url, method, body: raw ? (JSON.parse(raw) as unknown) : null });
  if (url === "https://oauth2.googleapis.com/token") {
    return Response.json({ access_token: "test-token", expires_in: 3600 });
  }
  if (url.startsWith(`${API}/loyaltyClass/`)) return new Response("{}", { status: classStatus });
  return Response.json({});
});

function setGoogleEnv() {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = {
    client_email: "loop@test.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
  process.env.GOOGLE_WALLET_ISSUER_ID = ISSUER;
  process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64 = Buffer.from(JSON.stringify(account)).toString("base64");
}

function clearGoogleEnv() {
  delete process.env.GOOGLE_WALLET_ISSUER_ID;
  delete process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64;
}

async function newMember(): Promise<Card> {
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  const joined = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: NOW });
  return joined.card;
}

async function fresh(): Promise<{ business: Business; program: Program }> {
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.id, business.id));
  return found;
}

const classCalls = () => calls.filter((call) => call.url.startsWith(`${API}/loyaltyClass`));
const objectCalls = () => calls.filter((call) => call.url.startsWith(`${API}/loyaltyObject`));
const objectUrl = (card: Card) => `${API}/loyaltyObject/${encodeURIComponent(`${ISSUER}.${card.serial}`)}`;

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_google", email: "google@example.com", name: "Test Owner", passwordHash: "x" });
  business = await createBusiness(db, {
    ownerUserId: "usr_google",
    name: "Test Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: null,
    longitude: null,
    now: NOW,
  });
  googleCard = await newMember();
  appleCard = await newMember();
  await newMember(); // a web-only card, in neither wallet
  const removed = await newMember();
  await db
    .update(cards)
    .set({ googleSavedAt: NOW, currentMessage: "Your 2nd stamp is in." })
    .where(eq(cards.id, googleCard.id));
  await db.update(cards).set({ appleInstalledAt: NOW }).where(eq(cards.id, appleCard.id));
  await db.update(cards).set({ googleSavedAt: NOW, removedAt: NOW }).where(eq(cards.id, removed.id));
  ({ business, program } = await fresh());
  vi.stubGlobal("fetch", fetchMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
  clearGoogleEnv();
});

beforeEach(() => {
  calls = [];
  classStatus = 200;
  fetchMock.mockClear();
  resetGoogleWalletTokenCache();
  setGoogleEnv();
});

afterEach(async () => {
  // Let any background delivery from the test finish before the next one starts.
  await new Promise((resolve) => setTimeout(resolve, 50));
  ({ business, program } = await fresh());
});

describe("syncGoogleWalletClass", () => {
  it("does nothing when Google Wallet isn't configured", async () => {
    clearGoogleEnv();
    expect(await syncGoogleWalletClass(db, business.id, BASE_URL)).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("replaces the business's one class with the current design", async () => {
    await db
      .update(businesses)
      .set({ design: { ...business.design, heroDataUrl: JPEG }, designVersion: 7 })
      .where(eq(businesses.id, business.id));
    expect(await syncGoogleWalletClass(db, business.id, BASE_URL)).toBe("updated");
    const [put] = classCalls();
    const id = `${ISSUER}.loop_${business.id}`;
    expect(put.method).toBe("PUT");
    expect(put.url).toBe(`${API}/loyaltyClass/${encodeURIComponent(id)}`);
    expect(put.body).toMatchObject({
      id,
      issuerName: "Test Café",
      programName: business.design.programName,
      hexBackgroundColor: business.design.backgroundColor,
      reviewStatus: "UNDER_REVIEW",
      programLogo: { sourceUri: { uri: `${BASE_URL}/api/public/businesses/${business.id}/logo.png?v=7` } },
      heroImage: { sourceUri: { uri: `${BASE_URL}/api/public/businesses/${business.id}/hero.png?v=7` } },
      textModulesData: [
        { id: "reward", body: business.design.rewardLine },
        { id: "terms", body: program.terms },
      ],
    });
  });

  it("leaves the banner off when there isn't a PNG or JPEG one", async () => {
    await db
      .update(businesses)
      .set({ design: { ...business.design, heroDataUrl: null } })
      .where(eq(businesses.id, business.id));
    await syncGoogleWalletClass(db, business.id, BASE_URL);
    expect(classCalls()[0].body).not.toHaveProperty("heroImage");
  });

  it("treats a missing class as nobody having saved the card yet", async () => {
    classStatus = 404;
    expect(await syncGoogleWalletClass(db, business.id, BASE_URL)).toBe("no_class");
    classStatus = 500;
    expect(await syncGoogleWalletClass(db, business.id, BASE_URL)).toBe("failed");
  });
});

describe("design and program changes reach Google Wallet", () => {
  it("publishing a design updates the class once and each saved card, silently", async () => {
    const design = { ...business.design, backgroundColor: "#123456", programName: "Bean card" };
    await publishDesign(db, business, design, actor, NOW, BASE_URL);
    await vi.waitFor(() => {
      expect(classCalls()).toHaveLength(1);
      expect(objectCalls()).toHaveLength(1);
    });

    expect(classCalls()[0].body).toMatchObject({ programName: "Bean card", hexBackgroundColor: "#123456" });
    // Only the active card saved to Google Wallet is patched, and no message is added.
    const [patch] = objectCalls();
    expect(patch.method).toBe("PATCH");
    expect(patch.url).toBe(objectUrl(googleCard));
    expect(patch.body).toMatchObject({
      loyaltyPoints: { balance: { string: `${googleCard.stamps}/${program.stampsRequired}` } },
    });
    expect(calls.some((call) => call.url.endsWith("/addMessage"))).toBe(false);

    const [after] = await db.select().from(cards).where(eq(cards.id, googleCard.id));
    expect(after.currentMessage).toBe("Your 2nd stamp is in.");
  });

  it("changing the program updates the stamp count out of the new length", async () => {
    const input: ProgramInput = {
      name: program.name,
      stampsRequired: 8,
      stampsPerVisit: program.stampsPerVisit,
      rewardTitle: program.rewardTitle,
      rewardDescription: program.rewardDescription,
      rewardValueCents: program.rewardValueCents,
      rewardCostCents: program.rewardCostCents,
      welcomeStamps: program.welcomeStamps,
      cooldownMinutes: program.cooldownMinutes,
      dailyMaxStamps: program.dailyMaxStamps,
      rewardExpiryDays: program.rewardExpiryDays,
      terms: "Eight stamps, one free coffee.",
    };
    await updateProgram(db, business, program, input, actor, NOW, BASE_URL);
    await vi.waitFor(() => {
      expect(classCalls()).toHaveLength(1);
      expect(objectCalls()).toHaveLength(1);
    });
    expect(classCalls()[0].body).toMatchObject({
      textModulesData: [{ id: "reward" }, { id: "terms", body: "Eight stamps, one free coffee." }],
    });
    expect(objectCalls()[0].body).toMatchObject({ loyaltyPoints: { balance: { string: `${googleCard.stamps}/8` } } });
    expect(calls.some((call) => call.url.endsWith("/addMessage"))).toBe(false);
  });

  it("a new business name reaches the class", async () => {
    await updateBusinessProfile(
      db,
      business,
      {
        name: "Test Café Two",
        category: business.category,
        tagline: business.tagline,
        description: business.description,
        address: business.address,
        city: business.city,
        latitude: business.latitude,
        longitude: business.longitude,
        phone: business.phone,
        website: business.website,
        hours: business.hours ?? DEFAULT_HOURS,
        avgOrderValueCents: business.avgOrderValueCents,
      },
      actor,
      NOW,
      BASE_URL,
    );
    await vi.waitFor(() => expect(classCalls()).toHaveLength(1));
    expect(classCalls()[0].body).toMatchObject({ issuerName: "Test Café Two" });
  });

  it("makes no Google calls when Google Wallet isn't configured", async () => {
    clearGoogleEnv();
    await publishDesign(db, business, { ...business.design, backgroundColor: "#654321" }, actor, NOW, BASE_URL);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the VIP card on Google Wallet", () => {
  it("gives only a VIP card its own banner, so normal cards keep following the class", async () => {
    process.env.APP_URL = BASE_URL;
    try {
      const vipDesign = { ...business.design, heroDataUrl: JPEG };
      await db
        .update(businesses)
        .set({ design: { ...business.design, heroDataUrl: JPEG }, vipDesign })
        .where(eq(businesses.id, business.id));
      const [normal] = await db.select().from(cards).where(eq(cards.id, googleCard.id));

      await syncGoogleWalletObject(db, normal, null);
      expect(objectCalls()[0].body).not.toHaveProperty("heroImage");

      calls = [];
      await syncGoogleWalletObject(db, { ...normal, vipCardAt: NOW }, null);
      expect(objectCalls()[0].body).toMatchObject({
        heroImage: { sourceUri: { uri: expect.stringContaining("/hero.png?v=") } },
      });
      expect(JSON.stringify(objectCalls()[0].body)).toContain("tier=vip");
    } finally {
      delete process.env.APP_URL;
      await db
        .update(businesses)
        .set({ design: business.design, vipDesign: null })
        .where(eq(businesses.id, business.id));
    }
  });
});

describe("walletCardCounts", () => {
  it("counts active cards in each wallet", async () => {
    expect(await walletCardCounts(db, business.id)).toEqual({ appleWallet: 1, googleWallet: 1 });
  });
});
