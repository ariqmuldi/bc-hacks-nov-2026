"use server";

import { z } from "zod";
import type { CounterState } from "@/components/customer/types";
import { getStaffContext } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { shortName } from "@/lib/format";
import { getBaseUrl } from "@/lib/request";
import { loadTapKeyContext } from "@/lib/services/customer-view";
import { currentDisplayCode, lastTapForKey } from "@/lib/services/taps";

const keySchema = z.string().min(1).max(64);

/**
 * What the counter display should show right now: the current one-time code as a tap
 * link, and the latest tap through this key. Only the business's signed-in team can
 * ask, because whoever can read the codes can hand out stamps.
 */
export async function getCounterState(key: unknown): Promise<CounterState> {
  const parsed = keySchema.safeParse(key);
  if (!parsed.success) return { ok: false, reason: "not_found" };
  const db = await getDb();
  const found = await loadTapKeyContext(db, parsed.data);
  if (!found) return { ok: false, reason: "not_found" };
  if (!(await getStaffContext(found.business.slug))) return { ok: false, reason: "signed_out" };
  if (!found.tapKey.active) return { ok: false, reason: "inactive" };

  const now = new Date();
  const code = await currentDisplayCode(db, found.tapKey, now);
  const last = await lastTapForKey(db, found.tapKey.id);
  return {
    ok: true,
    url: `${await getBaseUrl()}/t/${encodeURIComponent(found.tapKey.publicId)}?k=${encodeURIComponent(code.code)}`,
    expiresAt: code.expiresAt.getTime(),
    serverNow: now.getTime(),
    lastTap: last
      ? {
          eventId: last.eventId,
          type: last.type,
          customer: last.customer ? shortName(last.customer) : "Member",
          stamps: last.stamps,
          at: last.at.getTime(),
        }
      : null,
  };
}
