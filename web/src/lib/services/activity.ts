import "server-only";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { cards, events, memberships, staffMembers, tapKeys, users } from "@/lib/db/schema";
import type { Business, EventType } from "@/lib/db/schema";
import { describeEvent, sourceLabel } from "@/lib/domain/event-text";
import { csvRow } from "./csv";

export async function countActivity(db: DbOrTx, business: Business, types: EventType[] = []): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(events)
    .where(
      types.length > 0
        ? and(eq(events.businessId, business.id), inArray(events.type, types))
        : eq(events.businessId, business.id),
    );
  return row?.count ?? 0;
}

export type ActorNames = { staff: Map<string, string>; users: Map<string, string>; tapKeys: Map<string, string> };

/** Names of everyone and everything that can appear as "who did it" for a business. */
export async function actorNames(db: DbOrTx, businessId: string): Promise<ActorNames> {
  const staff = await db
    .select({ id: staffMembers.id, name: staffMembers.name })
    .from(staffMembers)
    .where(eq(staffMembers.businessId, businessId));
  const team = await db
    .select({ id: users.id, name: users.name })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.businessId, businessId));
  const keys = await db
    .select({ id: tapKeys.id, name: tapKeys.name })
    .from(tapKeys)
    .where(eq(tapKeys.businessId, businessId));
  return {
    staff: new Map(staff.map((row) => [row.id, row.name])),
    users: new Map(team.map((row) => [row.id, row.name])),
    tapKeys: new Map(keys.map((row) => [row.id, row.name])),
  };
}

type ActorFields = { staffId: string | null; userId: string | null; tapKeyId: string | null; source: string };

/** "Maya (staff)", "Jamie Rivera", "Front counter (tap key)", or how it happened when nobody did it by hand. */
export function actorLabel(row: ActorFields, names: ActorNames): string {
  if (row.staffId) return `${names.staff.get(row.staffId) ?? "Staff member"} (staff)`;
  if (row.userId) return names.users.get(row.userId) ?? "Team member";
  if (row.tapKeyId) return `${names.tapKeys.get(row.tapKeyId) ?? "Tap key"} (tap key)`;
  return sourceLabel(row.source);
}

/** Event names for the export. Unlike the on-screen titles, none starts with "+" (spreadsheets read that as a formula). */
const EXPORT_EVENT_LABELS: Record<EventType, string> = {
  join: "Joined",
  stamp: "Stamp",
  reward_earned: "Reward earned",
  redeem: "Reward redeemed",
  adjust: "Manual stamp change",
  reward_granted: "Reward granted by hand",
  reward_voided: "Reward voided",
  offer_applied: "Offer used",
  card_removed: "Card removed",
  card_restored: "Card added back",
  opt_out: "Promotions turned off",
  opt_in: "Promotions turned on",
  referral_bonus: "Referral bonus",
};

export const EXPORT_COLUMNS = [
  "Time (UTC)",
  "Local time",
  "Event",
  "Details",
  "Customer",
  "Card code",
  "Stamps",
  "Order amount",
  "How",
  "Who",
  "Reason",
  "Undone",
];

const EXPORT_BATCH = 1000;

/**
 * Every event for a business as CSV text, newest first, produced in batches so a
 * large history never sits in memory at once (DASH-13).
 */
export async function* exportActivityCsv(db: DbOrTx, business: Business): AsyncGenerator<string> {
  const names = await actorNames(db, business.id);
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: business.timezone,
    dateStyle: "short",
    timeStyle: "medium",
    hourCycle: "h23",
  });
  yield csvRow(EXPORT_COLUMNS);
  let cursor: { createdAt: Date; id: string } | null = null;
  for (;;) {
    const page: Array<{
      id: string;
      type: EventType;
      stampsDelta: number;
      amountCents: number | null;
      source: string;
      reason: string | null;
      meta: typeof events.$inferSelect.meta;
      staffId: string | null;
      userId: string | null;
      tapKeyId: string | null;
      undoneAt: Date | null;
      createdAt: Date;
      customer: string | null;
      scanCode: string;
    }> = await db
      .select({
        id: events.id,
        type: events.type,
        stampsDelta: events.stampsDelta,
        amountCents: events.amountCents,
        source: events.source,
        reason: events.reason,
        meta: events.meta,
        staffId: events.staffId,
        userId: events.userId,
        tapKeyId: events.tapKeyId,
        undoneAt: events.undoneAt,
        createdAt: events.createdAt,
        customer: cards.displayName,
        scanCode: cards.scanCode,
      })
      .from(events)
      .innerJoin(cards, eq(cards.id, events.cardId))
      .where(
        and(
          eq(events.businessId, business.id),
          cursor
            ? or(
                lt(events.createdAt, cursor.createdAt),
                and(eq(events.createdAt, cursor.createdAt), lt(events.id, cursor.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(events.createdAt), desc(events.id))
      .limit(EXPORT_BATCH);
    if (page.length === 0) return;
    let chunk = "";
    for (const row of page) {
      const text = describeEvent(row);
      chunk += csvRow([
        row.createdAt.toISOString(),
        local.format(row.createdAt),
        EXPORT_EVENT_LABELS[row.type] ?? row.type,
        text.detail,
        row.customer,
        row.scanCode,
        row.stampsDelta,
        row.amountCents === null ? "" : (row.amountCents / 100).toFixed(2),
        sourceLabel(row.source),
        actorLabel(row, names),
        row.reason,
        row.undoneAt ? "yes" : "",
      ]);
    }
    yield chunk;
    if (page.length < EXPORT_BATCH) return;
    const last = page[page.length - 1];
    cursor = { createdAt: last.createdAt, id: last.id };
  }
}
