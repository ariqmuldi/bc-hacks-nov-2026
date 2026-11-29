import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { businesses, users } from "@/lib/db/schema";
import type { Business } from "@/lib/db/schema";
import { createBusiness } from "@/lib/services/businesses";
import { addManager } from "@/lib/services/staff";
import { createTestDb } from "@/test/db";

// The actions read the session from cookies and redirect with Next's helpers. Stand those in
// so a real server action can run against the in-memory database as a chosen user.
const session = vi.hoisted(() => ({ token: null as string | null }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "loop_session" && session.token ? { name, value: session.token } : undefined),
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const { requirePermission, requireRole } = await import("./dal");
const { signToken } = await import("./tokens");
const { setStatusAction } = await import("@/app/dashboard/settings/actions");

const T0 = new Date("2026-11-18T20:00:00.000Z");

let db: Db;
let business: Business;

function signInAs(userId: string) {
  session.token = signToken({ uid: userId }, 3600);
}

function statusForm(status: "live" | "paused") {
  const form = new FormData();
  form.set("status", status);
  return form;
}

async function currentStatus() {
  const [row] = await db.select({ status: businesses.status }).from(businesses).where(eq(businesses.id, business.id));
  return row?.status;
}

beforeAll(async () => {
  process.env.SESSION_SECRET = "test-secret-for-role-checks";
  db = await createTestDb();
  await db.insert(users).values([
    { id: "usr_owner", email: "olive@example.com", name: "Olive Owner", passwordHash: "x" },
    { id: "usr_manager", email: "sam@example.com", name: "Sam Manager", passwordHash: "x" },
  ]);
  business = await createBusiness(db, {
    ownerUserId: "usr_owner",
    name: "Role Test Café",
    category: "coffee",
    address: "1 Test Street",
    city: "Vancouver, BC",
    latitude: null,
    longitude: null,
    now: T0,
  });
  const added = await addManager(db, {
    businessId: business.id,
    email: "sam@example.com",
    actor: { type: "user", id: "usr_owner", name: "Olive Owner" },
    now: T0,
  });
  if (!added.ok) throw new Error("manager setup failed");
});

beforeEach(() => {
  session.token = null;
});

describe("requireRole", () => {
  it("returns the business context when the caller has an allowed role", async () => {
    signInAs("usr_manager");
    const context = await requireRole("owner", "manager");
    expect(context.role).toBe("manager");
    expect(context.business.id).toBe(business.id);
    expect((await requirePermission("customers")).role).toBe("manager");
  });

  it("sends a manager back to the dashboard from owner-only checks", async () => {
    signInAs("usr_manager");
    await expect(requireRole("owner")).rejects.toThrow("REDIRECT:/dashboard");
    await expect(requirePermission("tapKeys")).rejects.toThrow("REDIRECT:/dashboard");
  });

  it("still sends signed-out visitors to sign in", async () => {
    await expect(requireRole("owner", "manager")).rejects.toThrow("REDIRECT:/login");
  });
});

describe("owner-only server actions", () => {
  it("refuses Go live from a manager and leaves the program as it was", async () => {
    signInAs("usr_manager");
    const before = await currentStatus();
    await expect(setStatusAction(statusForm(before === "live" ? "paused" : "live"))).rejects.toThrow(
      "REDIRECT:/dashboard",
    );
    expect(await currentStatus()).toBe(before);
  });

  it("lets the owner go live", async () => {
    signInAs("usr_owner");
    await db.update(businesses).set({ status: "draft" }).where(eq(businesses.id, business.id));
    await setStatusAction(statusForm("live"));
    expect(await currentStatus()).toBe("live");
  });
});
