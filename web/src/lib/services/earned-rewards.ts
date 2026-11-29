import "server-only";
import type { DbOrTx } from "@/lib/db/client";
import { events, rewards } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { DAY_MS } from "@/lib/time";
import type { ProgramContext } from "./automations";

/** Creates the rewards a full card earns, each with its log entry (PROG-04 sets the expiry). */
export async function createEarnedRewards(
  tx: DbOrTx,
  ctx: ProgramContext,
  cardId: string,
  count: number,
  now: Date,
  source: "tap" | "staff" | "app" | "dashboard" | "system",
): Promise<void> {
  for (let i = 0; i < count; i++) {
    const rewardId = newId("rwd");
    await tx.insert(rewards).values({
      id: rewardId,
      cardId,
      businessId: ctx.business.id,
      title: ctx.program.rewardTitle,
      valueCents: ctx.program.rewardValueCents,
      costCents: ctx.program.rewardCostCents,
      source: "earned",
      earnedAt: now,
      expiresAt:
        ctx.program.rewardExpiryDays === null ? null : new Date(now.getTime() + ctx.program.rewardExpiryDays * DAY_MS),
    });
    await tx.insert(events).values({
      id: newId("evt"),
      businessId: ctx.business.id,
      cardId,
      type: "reward_earned",
      rewardId,
      source,
      meta: { rewardTitle: ctx.program.rewardTitle, valueCents: ctx.program.rewardValueCents },
      createdAt: now,
    });
  }
}
