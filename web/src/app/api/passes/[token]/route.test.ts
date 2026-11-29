import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { createBusiness } from "@/lib/services/businesses";
import { joinProgram, loadProgramContext, registerDevice } from "@/lib/services/cards";
import { createTestDb } from "@/test/db";
import { GET } from "./route";

const NOW = new Date("2026-11-18T20:00:00.000Z");
const ENV_KEYS = [
  "APPLE_PASS_TYPE_ID",
  "APPLE_TEAM_ID",
  "APPLE_PASS_CERT_PEM_BASE64",
  "APPLE_PASS_KEY_PEM_BASE64",
  "APPLE_WWDR_PEM_BASE64",
];

// What Safari sends when a tap on "Add to Apple Wallet" navigates to the pass.
const fromBrowser = { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };
const fromScript = { accept: "*/*" };

let db: Db;
let token: string;

function download(accessToken: string, headers: Record<string, string>): Promise<Response> {
  return GET(new Request(`https://loop.test/api/passes/${accessToken}`, { headers }), {
    params: Promise.resolve({ token: accessToken }),
  });
}

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "usr_route", email: "route@example.com", name: "Owner", passwordHash: "x" });
  const business = await createBusiness(db, {
    ownerUserId: "usr_route",
    name: "Route Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: null,
    longitude: null,
    now: NOW,
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, business.id));
  const ctx = await loadProgramContext(db, business.id);
  if (!ctx) throw new Error("missing context");
  const { consumerId } = await registerDevice(db, { platform: "web" });
  const { card } = await joinProgram(db, { ctx, consumerId, source: "tap", isVisit: true, marketingOptIn: true, now: NOW });
  token = card.accessToken;
});

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  vi.restoreAllMocks();
});

describe("pass download when no pass can be made", () => {
  it("answers an unknown card link with 404", async () => {
    const response = await download("no-such-token", fromBrowser);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "not_found" } });
  });

  it("sends a phone to its web card when signing isn't set up, and tells a script why", async () => {
    const page = await download(token, fromBrowser);
    expect(page.status).toBe(303);
    expect(page.headers.get("location")).toBe(`/c/${token}?pass=failed`);

    const api = await download(token, fromScript);
    expect(api.status).toBe(404);
    expect(await api.json()).toMatchObject({ error: { code: "wallet_passes_unavailable" } });
  });

  it("sends a phone to its web card when signing breaks, instead of leaving it on an error page", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const notPem = Buffer.from("this is not a certificate").toString("base64");
    process.env.APPLE_PASS_TYPE_ID = "pass.com.loop.test";
    process.env.APPLE_TEAM_ID = "TEAM123456";
    process.env.APPLE_PASS_CERT_PEM_BASE64 = notPem;
    process.env.APPLE_PASS_KEY_PEM_BASE64 = notPem;
    process.env.APPLE_WWDR_PEM_BASE64 = notPem;

    const page = await download(token, fromBrowser);
    expect(page.status).toBe(303);
    expect(page.headers.get("location")).toBe(`/c/${token}?pass=failed`);
    expect(page.headers.get("cache-control")).toBe("no-store");

    const api = await download(token, fromScript);
    expect(api.status).toBe(500);
    expect(await api.json()).toMatchObject({ error: { code: "server_error" } });
    // The cause is logged for whoever runs the server, never shown to the customer.
    expect(logged).toHaveBeenCalled();
  });
});
