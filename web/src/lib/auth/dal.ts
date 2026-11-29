import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "@/lib/db/client";
import { businesses, memberships, programs, staffMembers, users } from "@/lib/db/schema";
import type { Business, Program } from "@/lib/db/schema";
import { rolesFor } from "@/lib/domain/roles";
import type { Permission, Role } from "@/lib/domain/roles";
import { BUSINESS_COOKIE, SESSION_COOKIE, STAFF_COOKIE } from "./cookies";
import { verifyToken } from "./tokens";

export type SessionUser = { id: string; email: string; name: string; isAdmin: boolean };
export type { Permission, Role };

export type BusinessContext = {
  user: SessionUser;
  business: Business;
  program: Program;
  role: Role;
  /** Every business this user can switch to. */
  businesses: Array<{ id: string; name: string }>;
};

/** Who performed an action, for the event log and audit trail. */
export type Actor =
  | { type: "user"; id: string; name: string }
  | { type: "staff"; id: string; name: string }
  | { type: "system"; id: null; name: string }
  | { type: "ai"; id: null; name: string };

export const SYSTEM_ACTOR: Actor = { type: "system", id: null, name: "Loop" };

export type StaffContext = {
  business: Business;
  program: Program;
  actor: Actor;
  /** True for owners and managers using staff mode from their dashboard session. */
  canManage: boolean;
};

/** The signed-in dashboard user, or null. Reads the session cookie, so call it at request time. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Sessions expire, so checking one depends on the current time. Waiting for the
  // request keeps that check (and everything rendered after it) out of prerendering.
  await connection();
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = verifyToken<{ uid: string }>(token);
  if (!payload) return null;
  const db = await getDb();
  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name, isAdmin: users.isAdmin })
    .from(users)
    .where(eq(users.id, payload.uid))
    .limit(1);
  return user ?? null;
});

/** The business the signed-in user is working in, or null when signed out or not onboarded. */
export const getBusinessContext = cache(async (): Promise<BusinessContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const db = await getDb();
  const list = await db
    .select({ business: businesses, role: memberships.role })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(eq(memberships.userId, user.id))
    .orderBy(asc(memberships.createdAt));
  if (list.length === 0) return null;
  const preferred = (await cookies()).get(BUSINESS_COOKIE)?.value;
  const chosen = list.find((entry) => entry.business.id === preferred) ?? list[0];
  const [program] = await db.select().from(programs).where(eq(programs.businessId, chosen.business.id)).limit(1);
  if (!program) return null;
  return {
    user,
    business: chosen.business,
    program,
    role: chosen.role,
    businesses: list.map((entry) => ({ id: entry.business.id, name: entry.business.name })),
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** For dashboard pages and actions: redirects to sign-in or onboarding when needed. */
export async function requireBusiness(): Promise<BusinessContext> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const context = await getBusinessContext();
  if (!context) redirect("/onboarding");
  return context;
}

/**
 * For dashboard actions limited to some roles. Same context as requireBusiness(),
 * but anyone without one of the allowed roles is sent back to the dashboard home.
 */
export async function requireRole(...allowed: Role[]): Promise<BusinessContext> {
  const context = await requireBusiness();
  if (!allowed.includes(context.role)) redirect("/dashboard");
  return context;
}

/** requireRole() with the roles the Team page's roles card allows for this permission. */
export async function requirePermission(permission: Permission): Promise<BusinessContext> {
  return requireRole(...rolesFor(permission));
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/dashboard");
  return user;
}

export function userActor(user: SessionUser): Actor {
  return { type: "user", id: user.id, name: user.name };
}

/**
 * Who is using staff mode for a business: a staff member signed in with a PIN,
 * or an owner/manager who is already signed in to the dashboard.
 */
export const getStaffContext = cache(async (businessSlug: string): Promise<StaffContext | null> => {
  await connection();
  const db = await getDb();
  const [found] = await db
    .select({ business: businesses, program: programs })
    .from(businesses)
    .innerJoin(programs, eq(programs.businessId, businesses.id))
    .where(eq(businesses.slug, businessSlug))
    .limit(1);
  if (!found) return null;

  const store = await cookies();
  const staffToken = store.get(STAFF_COOKIE)?.value;
  const staffPayload = staffToken ? verifyToken<{ sid: string; bid: string }>(staffToken) : null;
  if (staffPayload && staffPayload.bid === found.business.id) {
    const [staff] = await db.select().from(staffMembers).where(eq(staffMembers.id, staffPayload.sid)).limit(1);
    if (staff && staff.active && staff.businessId === found.business.id) {
      return { ...found, actor: { type: "staff", id: staff.id, name: staff.name }, canManage: false };
    }
  }

  const user = await getSessionUser();
  if (user) {
    const [membership] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.businessId, found.business.id)))
      .limit(1);
    if (membership) return { ...found, actor: userActor(user), canManage: true };
  }
  return null;
});
