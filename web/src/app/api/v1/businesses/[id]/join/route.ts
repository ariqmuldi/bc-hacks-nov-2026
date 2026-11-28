import { z } from "zod";
import { serializeCardById } from "@/lib/api/data";
import { ApiError, authedRoute, ok, readJsonObject } from "@/lib/api/http";
import { serializeOptions } from "@/lib/api/request";
import { joinProgram, loadProgramContext } from "@/lib/services/cards";

type Context = { params: Promise<{ id: string }> };

const bodySchema = z.object({ marketingOptIn: z.boolean().default(true) });

/** Gives the caller a card at this business. Joining twice returns the same card. */
export function POST(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const parsed = bodySchema.safeParse(await readJsonObject(request));
    if (!parsed.success) throw new ApiError("invalid_request", "Send marketingOptIn as true or false.");

    const ctx = await loadProgramContext(db, id);
    if (!ctx) throw new ApiError("not_found", "That business doesn't exist.");
    if (ctx.business.status !== "live") {
      throw new ApiError("conflict", `${ctx.business.name} isn't accepting new members right now.`);
    }

    const joined = await joinProgram(db, {
      ctx,
      consumerId: caller.consumerId,
      source: "app",
      isVisit: false,
      marketingOptIn: parsed.data.marketingOptIn,
      now,
    });
    const card = await serializeCardById(db, joined.card.id, caller, serializeOptions(request, now));
    if (!card) throw new ApiError("server_error", "Your card was created but couldn't be loaded. Try again.");
    return ok({ card }, joined.created ? 201 : 200);
  });
}
