import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, campaigns, offers, users } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { createBusiness } from "@/lib/services/businesses";
import { loadProgramContext } from "@/lib/services/cards";
import { createTestDb } from "@/test/db";

// The builder's action runs against an in-memory database as a signed-in owner.
let db: Db;
let business: Business;
let program: Program;
const owner = { id: "usr_builder", name: "Builder Owner", email: "builder@example.com" };

class Redirect extends Error {
  constructor(readonly url: string) {
    super(url);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("@/lib/db/client", () => ({ getDb: async () => db }));
vi.mock("@/lib/auth/dal", () => ({
  requirePermission: async () => ({ business, program, user: owner, role: "owner", businesses: [] }),
  userActor: (user: { id: string; name: string }) => ({ type: "user", id: user.id, name: user.name }),
}));

const { createPromotionAction } = await import("./actions");

function form(values: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) data.append(key, item);
  }
  return data;
}

/** Runs the action and returns where it redirected, or the state it returned. */
async function submit(values: Record<string, string | string[]>) {
  try {
    return { state: await createPromotionAction(null, form(values)), redirect: null };
  } catch (error) {
    if (error instanceof Redirect) return { state: null, redirect: error.url };
    throw error;
  }
}

const message = { bodyA: "Double stamps this afternoon.", bodyB: "", holdoutPercent: "10", name: "Afternoon boost" };

beforeAll(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: owner.id, email: owner.email, name: owner.name, passwordHash: "x" });
  const created = await createBusiness(db, {
    ownerUserId: owner.id,
    name: "Builder Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: 49.26,
    longitude: -123.25,
    now: new Date("2026-11-18T20:00:00.000Z"),
  });
  await db.update(businesses).set({ status: "live" }).where(eq(businesses.id, created.id));
  const ctx = await loadProgramContext(db, created.id);
  if (!ctx) throw new Error("missing context");
  ({ business, program } = ctx);
});

describe("createPromotionAction", () => {
  it("creates a weekly promotion for the chosen group", async () => {
    const result = await submit({ when: "weekly", weekdays: ["2", "4"], startHour: "14", endHour: "16", segment: "regular", ...message });
    expect(result.redirect).toMatch(/^\/dashboard\/promotions\?notice=started&focus=cmp_/);
    const id = new URL(result.redirect ?? "", "http://x").searchParams.get("focus") ?? "";
    const [saved] = await db.select().from(campaigns).where(eq(campaigns.id, id));
    expect(saved).toMatchObject({
      kind: "automation",
      status: "active",
      templateKey: null,
      name: "Afternoon boost",
      trigger: { type: "time_window", weekdays: [2, 4], startHour: 14, endHour: 16 },
      audience: { segment: "regular" },
      holdoutPercent: 10,
    });
  });

  it("ignores the audience for an event, which picks its own people", async () => {
    const result = await submit({ when: "event", event: "lapsed", days: "45", segment: "vip", ...message });
    const id = new URL(result.redirect ?? "", "http://x").searchParams.get("focus") ?? "";
    const [saved] = await db.select().from(campaigns).where(eq(campaigns.id, id));
    expect(saved).toMatchObject({ trigger: { type: "lapsed", days: 45 }, audience: { segment: "all" }, cooldownDays: 60 });
  });

  it("returns field errors instead of saving", async () => {
    const before = (await db.select().from(campaigns)).length;
    const weekly = await submit({ when: "weekly", startHour: "16", endHour: "14", segment: "all", ...message });
    expect(weekly.state).toMatchObject({
      ok: false,
      fields: { weekdays: "Pick at least one day.", endHour: "End after it starts, on the same day." },
    });
    const event = await submit({ when: "event", event: "stamps_from_reward", remaining: "9", ...message, bodyA: "Hi" });
    expect(event.state?.fields).toMatchObject({ remaining: "Enter a whole number from 1 to 3." });
    expect(event.state?.fields?.bodyA).toBeTruthy();
    expect((await db.select().from(campaigns)).length).toBe(before);
  });

  it("starts a perk for everyone without a message", async () => {
    const result = await submit({
      when: "perk",
      kind: "bonus_stamps",
      value: "2",
      title: "Bonus weekend",
      description: "Two extra stamps on every visit this weekend.",
      startsAt: "",
      endsAt: "",
      limitPerCard: "3",
    });
    expect(result.redirect).toMatch(/notice=perk/);
    const [perk] = await db.select().from(offers).where(eq(offers.businessId, business.id));
    expect(perk).toMatchObject({ scope: "everyone", kind: "bonus_stamps", value: 2, limitPerCard: 3, campaignId: null });

    const invalid = await submit({ when: "perk", kind: "percent_off", value: "99", title: "X", description: "", limitPerCard: "1", startsAt: "", endsAt: "" });
    expect(invalid.state?.fields).toMatchObject({ value: "Enter a discount from 5 to 90 percent." });
  });

  it("saves a one-off message as a draft broadcast", async () => {
    const result = await submit({ when: "once", mode: "draft", scheduledFor: "", segment: "new", ...message });
    expect(result.redirect).toMatch(/^\/dashboard\/promotions\/cmp_[^?]+\?notice=draft$/);
  });

  it("refuses an unknown kind of promotion", async () => {
    expect((await submit({ when: "nearby", ...message })).state).toEqual({ ok: false, message: "Pick when the promotion should happen." });
  });
});
