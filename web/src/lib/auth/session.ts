import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { and, eq, gt } from "drizzle-orm";
import { randomToken, sha256 } from "@/lib/crypto";
import { db, ensureDatabase } from "@/lib/db";
import { creators, sessions, type Creator } from "@/lib/db/schema";
import { env } from "@/lib/env";

const COOKIE = "trialcut_session";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

export async function createSession(creatorId: string): Promise<void> {
  const token = randomToken();
  await db.insert(sessions).values({
    id: sha256(token),
    creatorId,
    expiresAt: new Date(Date.now() + THIRTY_DAYS * 1000),
  });
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https://"),
    path: "/",
    maxAge: THIRTY_DAYS,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
  store.delete(COOKIE);
}

/** The signed-in creator, or null. Reads the session cookie, so it only runs at request time. */
export const getCurrentCreator = cache(async (): Promise<Creator | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  // The lookup depends on the clock and the database, so it must wait for a
  // real request. Without this, Next's prefetch render would run it early.
  await connection();
  await ensureDatabase();
  const rows = await db
    .select({ creator: creators })
    .from(sessions)
    .innerJoin(creators, eq(creators.id, sessions.creatorId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.creator ?? null;
});

/** For pages and actions that need a signed-in creator. */
export async function requireCreator(): Promise<Creator> {
  const creator = await getCurrentCreator();
  if (!creator) redirect("/sign-in");
  return creator;
}

/** For the app itself: signed in and finished with onboarding. */
export async function requireOnboardedCreator(): Promise<Creator> {
  const creator = await requireCreator();
  if (creator.onboardingStep !== "done") redirect("/onboarding");
  return creator;
}
