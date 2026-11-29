import { getDb } from "@/lib/db/client";
import { applePassToken, cardForPass, registerPassDevice, unregisterPassDevice } from "@/lib/wallet/web-service";

type Context = { params: Promise<{ deviceId: string; passTypeId: string; serial: string }> };

/** Wallet calls this when the pass is added to a device, with the token to push updates to. */
export async function POST(request: Request, { params }: Context) {
  const { deviceId, passTypeId, serial } = await params;
  const db = await getDb();
  const card = await cardForPass(db, serial, applePassToken(request));
  if (!card) return new Response(null, { status: 401 });

  let pushToken: unknown;
  try {
    pushToken = ((await request.json()) as { pushToken?: unknown }).pushToken;
  } catch {
    pushToken = undefined;
  }
  if (typeof pushToken !== "string" || pushToken.length === 0 || pushToken.length > 400) {
    return new Response(null, { status: 400 });
  }

  const outcome = await registerPassDevice(db, card, {
    deviceLibraryId: deviceId,
    passTypeId,
    serial,
    pushToken,
    now: new Date(),
  });
  return new Response(null, { status: outcome === "created" ? 201 : 200 });
}

/** Wallet calls this when the pass is deleted from a device. */
export async function DELETE(request: Request, { params }: Context) {
  const { deviceId, passTypeId, serial } = await params;
  const db = await getDb();
  const card = await cardForPass(db, serial, applePassToken(request));
  if (!card) return new Response(null, { status: 401 });
  await unregisterPassDevice(db, card, { deviceLibraryId: deviceId, passTypeId, serial, now: new Date() });
  return new Response(null, { status: 200 });
}
