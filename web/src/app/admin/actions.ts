"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { destroySession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { auditLog, businesses } from "@/lib/db/schema";
import { resetDemo } from "@/lib/db/seed";
import { newId } from "@/lib/ids";
import { tick } from "@/lib/services/scheduler";

/** Verified businesses are listed in the consumer app (ADM-01). */
export async function setVerified(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const businessId = String(formData.get("businessId") ?? "");
  const verified = formData.get("verified") === "true";
  const db = await getDb();
  const now = new Date();
  const [updated] = await db
    .update(businesses)
    .set({ verifiedAt: verified ? now : null, updatedAt: now })
    .where(eq(businesses.id, businessId))
    .returning({ id: businesses.id, name: businesses.name });
  if (updated) {
    await db.insert(auditLog).values({
      id: newId("aud"),
      businessId: updated.id,
      actorType: "admin",
      actorId: admin.id,
      actorName: admin.name,
      action: verified ? "business.verify" : "business.unverify",
      targetType: "business",
      targetId: updated.id,
      summary: verified ? `Verified ${updated.name}` : `Removed verification from ${updated.name}`,
      createdAt: now,
    });
  }
  refresh();
}

/** Emergency stop: pauses a business so no cards are issued and no messages go out (ADM-04). */
export async function setPaused(formData: FormData): Promise<void> {
  await requireAdmin();
  const businessId = String(formData.get("businessId") ?? "");
  const paused = formData.get("paused") === "true";
  const db = await getDb();
  await db
    .update(businesses)
    .set({ status: paused ? "paused" : "live", updatedAt: new Date() })
    .where(eq(businesses.id, businessId));
  refresh();
}

export async function runSchedulerNow(): Promise<void> {
  await requireAdmin();
  await tick();
  refresh();
}

/** Wipes every table and loads the demo again. Signs everyone out, because user accounts are wiped too. */
export async function resetDemoData(formData: FormData): Promise<void> {
  await requireAdmin();
  if (formData.get("confirm") !== "RESET") return;
  const db = await getDb();
  await resetDemo(db);
  await destroySession();
  redirect("/login");
}
