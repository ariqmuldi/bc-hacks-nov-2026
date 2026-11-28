import { loadBusinessBundles, loadOpenOffers } from "@/lib/api/data";
import { ApiError, authedRoute, ok } from "@/lib/api/http";
import { parseOrigin, serializeOptions } from "@/lib/api/request";
import { serializeBusinessDetail } from "@/lib/api/serializers";

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Context) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const { id } = await params;
    const [bundle] = await loadBusinessBundles(db, { ids: [id] }, caller.consumerId, now);
    // A business that isn't live is only visible to people who already hold its card.
    if (!bundle || (bundle.business.status !== "live" && !bundle.membership)) {
      throw new ApiError("not_found", "That business doesn't exist.");
    }
    const offers = await loadOpenOffers(db, id, now);
    const options = serializeOptions(request, now, parseOrigin(new URL(request.url)));
    return ok({ business: serializeBusinessDetail(bundle, offers, options) });
  });
}
