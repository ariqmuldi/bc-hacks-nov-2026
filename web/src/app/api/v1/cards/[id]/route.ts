import { z } from "zod";
import { loadActivity, loadMessages, requireOwnCard, serializeCardById, serializeOneCard } from "@/lib/api/data";
import { ApiError, authedRoute, ok, readJsonObject } from "@/lib/api/http";
import { serializeOptions } from "@/lib/api/request";
import { markCardRemoved, setMarketingOptIn } from "@/lib/services/cards";

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const card = await requireOwnCard(db, caller, id);
    return ok({
      card: await serializeOneCard(db, card, caller, serializeOptions(request, now)),
      activity: await loadActivity(db, card.id),
      messages: await loadMessages(db, { cardIds: [card.id], limit: 50 }),
    });
  });
}

const patchSchema = z.object({ marketingOptIn: z.boolean() });

/** Turns promotional messages on or off. Stamp and reward updates always arrive. */
export function PATCH(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const parsed = patchSchema.safeParse(await readJsonObject(request));
    if (!parsed.success) throw new ApiError("invalid_request", "Send marketingOptIn as true or false.");
    const card = await requireOwnCard(db, caller, id);
    await setMarketingOptIn(db, card.id, parsed.data.marketingOptIn, now);
    const updated = await serializeCardById(db, card.id, caller, serializeOptions(request, now));
    if (!updated) throw new ApiError("not_found", "That card doesn't exist.");
    return ok({ card: updated });
  });
}

/** Leaves the program. The business keeps its visit history; the card leaves the caller's list. */
export function DELETE(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const card = await requireOwnCard(db, caller, id);
    await markCardRemoved(db, card.id, now);
    return new Response(null, { status: 204 });
  });
}
