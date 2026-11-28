import { getDb } from "@/lib/db/client";
import { updatedSerials } from "@/lib/wallet/web-service";

type Context = { params: Promise<{ deviceId: string; passTypeId: string }> };

/**
 * After a push, Wallet asks which of the device's passes changed since the tag it
 * last saw. Apple sends no authorization header on this request.
 */
export async function GET(request: Request, { params }: Context) {
  const { deviceId, passTypeId } = await params;
  const since = new URL(request.url).searchParams.get("passesUpdatedSince");
  const db = await getDb();
  const updated = await updatedSerials(db, { deviceLibraryId: deviceId, passTypeId, since });
  if (!updated) return new Response(null, { status: 204 });
  return Response.json(updated, { headers: { "cache-control": "no-store" } });
}
