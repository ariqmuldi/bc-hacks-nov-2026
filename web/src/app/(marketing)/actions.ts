"use server";

import { isValidEmail, normalizeEmail } from "@/lib/auth/accounts";
import { db, ensureDatabase } from "@/lib/db";
import { waitlist } from "@/lib/db/schema";

export type WaitlistState = { status: "idle" | "joined" | "error"; message?: string };

export async function joinWaitlist(_previous: WaitlistState, formData: FormData): Promise<WaitlistState> {
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  if (!isValidEmail(email)) {
    return { status: "error", message: "That doesn't look like an email address." };
  }
  await ensureDatabase();
  await db.insert(waitlist).values({ email }).onConflictDoNothing();
  return { status: "joined" };
}
