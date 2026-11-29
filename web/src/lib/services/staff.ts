import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import type { Actor } from "@/lib/auth/dal";
import type { Db, DbOrTx } from "@/lib/db/client";
import { auditLog, cards, events, memberships, staffMembers, tapKeys, users } from "@/lib/db/schema";
import type { AuditEntry, Business, Card, StaffMember, TapKey } from "@/lib/db/schema";
import { likePattern } from "@/lib/db/sql";
import { offerChangesStamps } from "@/lib/domain/defaults";
import { describeEvent } from "@/lib/domain/event-text";
import { newId } from "@/lib/ids";
import { HOUR_MS, MINUTE_MS } from "@/lib/time";
import type { ProgramContext } from "./automations";
import { isValidPin, pinLookup } from "./businesses";
import { UNDO_WINDOW_MINUTES, activeOfferForCard, availableRewards } from "./cards";
import { extractScanCode } from "./staff-utils";
import { createTapKey } from "./taps";

async function writeAudit(
  tx: DbOrTx,
  input: {
    businessId: string;
    actor: Actor;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
    now: Date;
  },
): Promise<void> {
  await tx.insert(auditLog).values({
    id: newId("aud"),
    businessId: input.businessId,
    actorType: input.actor.type,
    actorId: input.actor.id,
    actorName: input.actor.name,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    summary: input.summary,
    createdAt: input.now,
  });
}

// --- Customers at the counter (TAP-11) ---------------------------------------------------------

/** What staff mode shows about one customer. Plain data, safe to send to the browser. */
export type StaffCustomer = {
  cardId: string;
  name: string;
  hasName: boolean;
  scanCode: string;
  stamps: number;
  stampsRequired: number;
  rewardTitle: string;
  rewards: Array<{ id: string; title: string; expiresAt: number | null }>;
  /** The offer that will apply on their next stamp, if any. */
  offer: { title: string; description: string; changesStamps: boolean } | null;
  visitCount: number;
  lastVisitAt: number | null;
  blocked: boolean;
  removed: boolean;
  message: string | null;
};

export function memberLabel(card: Pick<Card, "displayName" | "scanCode">): string {
  return card.displayName ?? `Member ${card.scanCode.slice(-4)}`;
}

export async function staffCustomerView(
  db: DbOrTx,
  ctx: ProgramContext,
  card: Card,
  now: Date,
): Promise<StaffCustomer> {
  const rewards = await availableRewards(db, card.id, now);
  const active = await activeOfferForCard(db, card, now);
  return {
    cardId: card.id,
    name: memberLabel(card),
    hasName: card.displayName !== null,
    scanCode: card.scanCode,
    stamps: card.stamps,
    stampsRequired: ctx.program.stampsRequired,
    rewardTitle: ctx.program.rewardTitle,
    rewards: rewards.map((reward) => ({
      id: reward.id,
      title: reward.title,
      expiresAt: reward.expiresAt?.getTime() ?? null,
    })),
    offer: active
      ? {
          title: active.offer.title,
          description: active.offer.description,
          changesStamps: offerChangesStamps(active.offer.kind),
        }
      : null,
    visitCount: card.visitCount,
    lastVisitAt: card.lastVisitAt?.getTime() ?? null,
    blocked: card.blockedAt !== null,
    removed: card.removedAt !== null,
    message: card.currentMessage,
  };
}

export async function findCardById(db: DbOrTx, businessId: string, cardId: string): Promise<Card | null> {
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, cardId), eq(cards.businessId, businessId)))
    .limit(1);
  return card ?? null;
}

export async function findCardByScanCode(db: DbOrTx, businessId: string, text: string): Promise<Card | null> {
  const code = extractScanCode(text);
  if (!code) return null;
  const [card] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.scanCode, code), eq(cards.businessId, businessId)))
    .limit(1);
  return card ?? null;
}

/** Finds this business's cards by card code, name or phone. An exact code match comes first. */
export async function searchCards(db: DbOrTx, businessId: string, query: string, limit = 8): Promise<Card[]> {
  const text = query.trim();
  if (text.length < 2) return [];
  const exact = await findCardByScanCode(db, businessId, text);
  const pattern = likePattern(text);
  const digits = text.replace(/\D/g, "");
  const matches = await db
    .select()
    .from(cards)
    .where(
      and(
        eq(cards.businessId, businessId),
        or(
          ilike(cards.displayName, pattern),
          ilike(cards.scanCode, pattern),
          ilike(cards.phone, pattern),
          // Match phone numbers however they were typed in: "5550199" finds "604-555-0199".
          digits.length >= 4
            ? sql`regexp_replace(coalesce(${cards.phone}, ''), '[^0-9]', '', 'g') like ${`%${digits}%`}`
            : undefined,
        ),
      ),
    )
    .orderBy(sql`${cards.lastVisitAt} desc nulls last`)
    .limit(limit);
  const list = exact ? [exact, ...matches.filter((card) => card.id !== exact.id)] : matches;
  return list.slice(0, limit);
}

// --- Shift activity and undo (TAP-12) -----------------------------------------------------------

export type ShiftItem = {
  eventId: string;
  cardId: string;
  customer: string;
  type: "stamp" | "redeem";
  title: string;
  detail: string | null;
  at: number;
  undone: boolean;
  /** Still inside the undo window and not undone yet. */
  canUndo: boolean;
};

/** What this person did in staff mode over the last 12 hours, newest first. */
export async function shiftActivity(db: DbOrTx, business: Business, actor: Actor, now: Date): Promise<ShiftItem[]> {
  if (actor.id === null) return [];
  const mine = actor.type === "staff" ? eq(events.staffId, actor.id) : eq(events.userId, actor.id);
  const list = await db
    .select({
      id: events.id,
      cardId: events.cardId,
      type: events.type,
      stampsDelta: events.stampsDelta,
      amountCents: events.amountCents,
      source: events.source,
      reason: events.reason,
      meta: events.meta,
      undoneAt: events.undoneAt,
      createdAt: events.createdAt,
      displayName: cards.displayName,
      scanCode: cards.scanCode,
    })
    .from(events)
    .innerJoin(cards, eq(cards.id, events.cardId))
    .where(
      and(
        eq(events.businessId, business.id),
        mine,
        eq(events.source, "staff"),
        inArray(events.type, ["stamp", "redeem"]),
        gte(events.createdAt, new Date(now.getTime() - 12 * HOUR_MS)),
      ),
    )
    .orderBy(desc(events.createdAt))
    .limit(20);
  return list.map((row) => {
    const text = describeEvent({ ...row, source: "counter" });
    const undone = row.undoneAt !== null;
    return {
      eventId: row.id,
      cardId: row.cardId,
      customer: memberLabel(row),
      type: row.type === "redeem" ? "redeem" : "stamp",
      title: text.title,
      detail: text.detail,
      at: row.createdAt.getTime(),
      undone,
      canUndo: !undone && now.getTime() - row.createdAt.getTime() <= UNDO_WINDOW_MINUTES * MINUTE_MS,
    };
  });
}

// --- Staff members (DASH-22, TAP-10) ------------------------------------------------------------

export async function listStaff(db: DbOrTx, businessId: string): Promise<StaffMember[]> {
  return db
    .select()
    .from(staffMembers)
    .where(eq(staffMembers.businessId, businessId))
    .orderBy(desc(staffMembers.active), asc(staffMembers.name));
}

export async function touchStaff(db: DbOrTx, staffId: string, now: Date): Promise<void> {
  await db.update(staffMembers).set({ lastActiveAt: now }).where(eq(staffMembers.id, staffId));
}

export type StaffChangeResult = { ok: true } | { ok: false; reason: "not_found" | "invalid_pin" | "pin_taken" };

export async function changeStaffPin(
  db: Db,
  input: { businessId: string; staffId: string; pin: string; actor: Actor; now: Date },
): Promise<StaffChangeResult> {
  if (!isValidPin(input.pin)) return { ok: false, reason: "invalid_pin" };
  const lookup = pinLookup(input.businessId, input.pin);
  return db.transaction(async (tx): Promise<StaffChangeResult> => {
    const [staff] = await tx
      .select()
      .from(staffMembers)
      .where(and(eq(staffMembers.id, input.staffId), eq(staffMembers.businessId, input.businessId)))
      .limit(1);
    if (!staff) return { ok: false, reason: "not_found" };
    const [taken] = await tx
      .select({ id: staffMembers.id })
      .from(staffMembers)
      .where(and(eq(staffMembers.businessId, input.businessId), eq(staffMembers.pinLookup, lookup)))
      .limit(1);
    if (taken && taken.id !== staff.id) return { ok: false, reason: "pin_taken" };
    await tx.update(staffMembers).set({ pinLookup: lookup }).where(eq(staffMembers.id, staff.id));
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "staff.pin",
      targetType: "staff",
      targetId: staff.id,
      summary: `Changed the PIN for ${staff.name}`,
      now: input.now,
    });
    return { ok: true };
  });
}

export async function setStaffActive(
  db: Db,
  input: { businessId: string; staffId: string; active: boolean; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [staff] = await tx
      .update(staffMembers)
      .set({ active: input.active })
      .where(and(eq(staffMembers.id, input.staffId), eq(staffMembers.businessId, input.businessId)))
      .returning();
    if (!staff) return false;
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: input.active ? "staff.reactivate" : "staff.deactivate",
      targetType: "staff",
      targetId: staff.id,
      summary: `${input.active ? "Reactivated" : "Deactivated"} staff member ${staff.name}`,
      now: input.now,
    });
    return true;
  });
}

/** How many logged actions each staff member has, so the Team page can tell who has never been used. */
export async function staffActionCounts(db: DbOrTx, businessId: string): Promise<Map<string, number>> {
  const list = await db
    .select({ staffId: events.staffId, count: sql<number>`count(*)::int` })
    .from(events)
    .where(and(eq(events.businessId, businessId), sql`${events.staffId} is not null`))
    .groupBy(events.staffId);
  return new Map(list.flatMap((row) => (row.staffId ? [[row.staffId, row.count] as const] : [])));
}

/**
 * Deletes a staff member added by mistake. Only works while they have no logged
 * actions; after that, deactivate them instead so the history keeps their name.
 */
export async function removeUnusedStaff(
  db: Db,
  input: { businessId: string; staffId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [used] = await tx
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.businessId, input.businessId), eq(events.staffId, input.staffId)))
      .limit(1);
    if (used) return false;
    const [staff] = await tx
      .delete(staffMembers)
      .where(and(eq(staffMembers.id, input.staffId), eq(staffMembers.businessId, input.businessId)))
      .returning();
    if (!staff) return false;
    await tx.update(tapKeys).set({ staffId: null }).where(eq(tapKeys.staffId, staff.id));
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "staff.remove",
      targetType: "staff",
      targetId: staff.id,
      summary: `Removed staff member ${staff.name}, who had no activity`,
      now: input.now,
    });
    return true;
  });
}

// --- Owners and managers ---------------------------------------------------------------------------

export type TeamMember = { userId: string; name: string; email: string; role: "owner" | "manager"; since: Date };

export async function listManagers(db: DbOrTx, businessId: string): Promise<TeamMember[]> {
  return db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: memberships.role,
      since: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.businessId, businessId))
    .orderBy(desc(memberships.role), asc(memberships.createdAt));
}

export type AddManagerResult = { ok: true; name: string } | { ok: false; reason: "no_user" | "already_member" };

/** Gives an existing Loop user manager access. They must have signed up first. */
export async function addManager(
  db: Db,
  input: { businessId: string; email: string; actor: Actor; now: Date },
): Promise<AddManagerResult> {
  const email = input.email.trim().toLowerCase();
  return db.transaction(async (tx): Promise<AddManagerResult> => {
    const [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) return { ok: false, reason: "no_user" };
    const [existing] = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.businessId, input.businessId)))
      .limit(1);
    if (existing) return { ok: false, reason: "already_member" };
    await tx
      .insert(memberships)
      .values({ userId: user.id, businessId: input.businessId, role: "manager", createdAt: input.now });
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "team.add_manager",
      targetType: "user",
      targetId: user.id,
      summary: `Added ${user.name} (${user.email}) as a manager`,
      now: input.now,
    });
    return { ok: true, name: user.name };
  });
}

/** Removes a manager. Owners can't be removed here, so a business always keeps an owner. */
export async function removeManager(
  db: Db,
  input: { businessId: string; userId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(memberships)
      .where(
        and(
          eq(memberships.businessId, input.businessId),
          eq(memberships.userId, input.userId),
          eq(memberships.role, "manager"),
        ),
      )
      .returning();
    if (!removed) return false;
    const [user] = await tx.select({ name: users.name }).from(users).where(eq(users.id, input.userId)).limit(1);
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "team.remove_manager",
      targetType: "user",
      targetId: input.userId,
      summary: `Removed ${user?.name ?? "a manager"} from the team`,
      now: input.now,
    });
    return true;
  });
}

// --- Tap keys (TAP-01, TAP-04, SEC-03, SEC-07) ------------------------------------------------------

export type TapKeyRow = TapKey & { staffName: string | null };

export async function listTapKeys(db: DbOrTx, businessId: string): Promise<TapKeyRow[]> {
  const list = await db
    .select({ tapKey: tapKeys, staffName: staffMembers.name })
    .from(tapKeys)
    .leftJoin(staffMembers, eq(staffMembers.id, tapKeys.staffId))
    .where(eq(tapKeys.businessId, businessId))
    .orderBy(desc(tapKeys.active), asc(tapKeys.createdAt));
  return list.map(({ tapKey, staffName }) => ({ ...tapKey, staffName }));
}

export async function addTapKey(
  db: Db,
  input: { businessId: string; name: string; mode: "static" | "secure"; actor: Actor; now: Date },
): Promise<TapKey> {
  return db.transaction(async (tx) => {
    const tapKey = await createTapKey(tx, {
      businessId: input.businessId,
      name: input.name.trim(),
      mode: input.mode,
      now: input.now,
    });
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "tap_key.create",
      targetType: "tap_key",
      targetId: tapKey.id,
      summary: `Added tap key "${tapKey.name}" (${input.mode === "secure" ? "secure tag" : "plain sticker"})`,
      now: input.now,
    });
    return tapKey;
  });
}

export async function updateTapKey(
  db: Db,
  input: {
    businessId: string;
    tapKeyId: string;
    name?: string;
    /** A staff member id, or null to unassign. Leave undefined to keep the current one. */
    staffId?: string | null;
    actor: Actor;
    now: Date;
  },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const changes: Partial<typeof tapKeys.$inferInsert> = {};
    if (input.name !== undefined) changes.name = input.name.trim();
    if (input.staffId !== undefined) {
      if (input.staffId !== null) {
        const [staff] = await tx
          .select({ id: staffMembers.id })
          .from(staffMembers)
          .where(and(eq(staffMembers.id, input.staffId), eq(staffMembers.businessId, input.businessId)))
          .limit(1);
        if (!staff) return false;
      }
      changes.staffId = input.staffId;
    }
    if (Object.keys(changes).length === 0) return true;
    const [tapKey] = await tx
      .update(tapKeys)
      .set(changes)
      .where(and(eq(tapKeys.id, input.tapKeyId), eq(tapKeys.businessId, input.businessId)))
      .returning();
    if (!tapKey) return false;
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "tap_key.update",
      targetType: "tap_key",
      targetId: tapKey.id,
      summary: `Updated tap key "${tapKey.name}"`,
      now: input.now,
    });
    return true;
  });
}

/** Switches a tap key off (lost or stolen) or back on. Takes effect on the next tap (SEC-03). */
export async function setTapKeyActive(
  db: Db,
  input: { businessId: string; tapKeyId: string; active: boolean; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [tapKey] = await tx
      .update(tapKeys)
      .set({ active: input.active })
      .where(and(eq(tapKeys.id, input.tapKeyId), eq(tapKeys.businessId, input.businessId)))
      .returning();
    if (!tapKey) return false;
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: input.active ? "tap_key.reactivate" : "tap_key.deactivate",
      targetType: "tap_key",
      targetId: tapKey.id,
      summary: `${input.active ? "Reactivated" : "Deactivated"} tap key "${tapKey.name}"`,
      now: input.now,
    });
    return true;
  });
}

/** Deletes a tap key created by mistake. Only works while it has never been tapped. */
export async function deleteUnusedTapKey(
  db: Db,
  input: { businessId: string; tapKeyId: string; actor: Actor; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [tapKey] = await tx
      .delete(tapKeys)
      .where(and(eq(tapKeys.id, input.tapKeyId), eq(tapKeys.businessId, input.businessId), eq(tapKeys.tapCount, 0)))
      .returning();
    if (!tapKey) return false;
    await writeAudit(tx, {
      businessId: input.businessId,
      actor: input.actor,
      action: "tap_key.delete",
      targetType: "tap_key",
      targetId: tapKey.id,
      summary: `Deleted unused tap key "${tapKey.name}"`,
      now: input.now,
    });
    return true;
  });
}

// --- Audit log (DASH-24) --------------------------------------------------------------------------------

export async function listAuditLog(
  db: DbOrTx,
  businessId: string,
  limit = 100,
  offset = 0,
): Promise<AuditEntry[]> {
  return db
    .select()
    .from(auditLog)
    .where(eq(auditLog.businessId, businessId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit)
    .offset(offset);
}

export async function countAuditLog(db: DbOrTx, businessId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLog)
    .where(eq(auditLog.businessId, businessId));
  return row?.count ?? 0;
}
