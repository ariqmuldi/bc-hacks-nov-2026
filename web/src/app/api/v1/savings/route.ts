import { loadSavings } from "@/lib/api/data";
import { authedRoute, ok } from "@/lib/api/http";

export function GET(request: Request) {
  return authedRoute(request, async ({ db, caller, now }) => ok({ savings: await loadSavings(db, caller, now) }));
}
