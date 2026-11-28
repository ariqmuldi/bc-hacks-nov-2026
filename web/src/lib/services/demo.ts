import "server-only";
import { findOrCreateCreator } from "@/lib/auth/accounts";
import type { Creator } from "@/lib/db/schema";

export async function ensureDemoAccount(): Promise<Creator> {
  return findOrCreateCreator({ email: "demo@trialcut.local", name: "Demo creator" });
}
