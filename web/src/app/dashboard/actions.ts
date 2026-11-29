"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { getBusinessContext, requireBusiness } from "@/lib/auth/dal";
import { selectBusiness } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { memberships } from "@/lib/db/schema";
import { describeEvent } from "@/lib/domain/event-text";
import type { EventKind, EventTone } from "@/lib/domain/event-text";
import { shortName } from "@/lib/format";
import { recentActivity } from "@/lib/services/analytics";

export async function switchBusiness(businessId: string): Promise<void> {
  const { user } = await requireBusiness();
  const db = await getDb();
  const [membership] = await db
    .select({ businessId: memberships.businessId })
    .from(memberships)
    .where(and(eq(memberships.userId, user.id), eq(memberships.businessId, businessId)))
    .limit(1);
  if (!membership) return;
  await selectBusiness(businessId);
  refresh();
}

export type FeedItem = {
  id: string;
  cardId: string;
  customer: string;
  title: string;
  detail: string | null;
  tone: EventTone;
  type: EventKind;
  at: number;
};

/** Latest activity for the live feed (DASH-02). Returns nothing when signed out. */
export async function getFeed(limit = 12): Promise<FeedItem[]> {
  const context = await getBusinessContext();
  if (!context) return [];
  const db = await getDb();
  const rows = await recentActivity(db, context.business, {
    limit: Math.max(1, Math.min(50, limit)),
    types: ["join", "stamp", "reward_earned", "redeem", "card_removed", "adjust"],
  });
  return rows.map((row) => {
    const text = describeEvent(row);
    return {
      id: row.id,
      cardId: row.cardId,
      customer: row.customer ? shortName(row.customer) : `Member ${row.scanCode.slice(-4)}`,
      title: text.title,
      detail: text.detail,
      tone: text.tone,
      type: row.type,
      at: row.createdAt.getTime(),
    };
  });
}
