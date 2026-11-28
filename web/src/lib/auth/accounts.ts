import "server-only";
import { eq } from "drizzle-orm";
import { db, ensureDatabase } from "@/lib/db";
import { creatorProfiles, creators, type Creator } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { DEFAULT_SETTINGS } from "@/types/domain";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

/** Signing in with a new address creates the account. */
export async function findOrCreateCreator(input: {
  email: string;
  name?: string | null;
  avatarUrl?: string | null;
}): Promise<Creator> {
  await ensureDatabase();
  const email = normalizeEmail(input.email);
  const existing = await db.select().from(creators).where(eq(creators.email, email)).limit(1);
  if (existing[0]) {
    if ((input.name && !existing[0].name) || (input.avatarUrl && !existing[0].avatarUrl)) {
      const [updated] = await db
        .update(creators)
        .set({
          name: existing[0].name ?? input.name ?? null,
          avatarUrl: existing[0].avatarUrl ?? input.avatarUrl ?? null,
        })
        .where(eq(creators.id, existing[0].id))
        .returning();
      return updated;
    }
    return existing[0];
  }
  const id = newId("cr");
  const [created] = await db
    .insert(creators)
    .values({
      id,
      email,
      name: input.name ?? null,
      avatarUrl: input.avatarUrl ?? null,
      settings: DEFAULT_SETTINGS,
    })
    .returning();
  await db.insert(creatorProfiles).values({ creatorId: id });
  return created;
}
