import { isCategory, loadBusinessBundles, matchesQuery } from "@/lib/api/data";
import { ApiError, authedRoute, ok } from "@/lib/api/http";
import { parseOrigin, serializeOptions } from "@/lib/api/request";
import { serializeBusinessSummary } from "@/lib/api/serializers";

/** Lists live, verified businesses, nearest first when the caller shares a location. */
export function GET(request: Request) {
  return authedRoute(request, async ({ db, caller, now }) => {
    const url = new URL(request.url);
    const category = url.searchParams.get("category");
    if (category !== null && !isCategory(category)) {
      throw new ApiError("invalid_request", "That isn't a category we know.");
    }
    const query = url.searchParams.get("q") ?? "";
    const options = serializeOptions(request, now, parseOrigin(url));

    const bundles = await loadBusinessBundles(db, { listed: true }, caller.consumerId, now);
    const businesses = bundles
      .filter((bundle) => (category ? bundle.business.category === category : true))
      .filter((bundle) => matchesQuery(bundle, query))
      .map((bundle) => serializeBusinessSummary(bundle, options))
      .sort((a, b) =>
        a.distanceMeters !== null && b.distanceMeters !== null
          ? a.distanceMeters - b.distanceMeters || a.name.localeCompare(b.name)
          : a.name.localeCompare(b.name),
      );
    return ok({ businesses });
  });
}
