import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { jobs } from "@/lib/db/schema";

/**
 * Why the most recent faceless reel could not be made, or null when the last
 * attempt worked (or is still running). Without this a failed attempt would
 * leave the page looking as if nothing had been asked for.
 */
export async function lastGenerationError(creatorId: string): Promise<string | null> {
  const [latest] = await db
    .select({ status: jobs.status, lastError: jobs.lastError })
    .from(jobs)
    .where(and(eq(jobs.creatorId, creatorId), eq(jobs.type, "faceless.generate")))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  if (latest?.status !== "failed") return null;
  const message = (latest.lastError ?? "Something went wrong while making it").trim();
  return /[.?!]$/.test(message) ? message : `${message}.`;
}
