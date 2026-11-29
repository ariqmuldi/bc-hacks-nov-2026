import { eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { getSecret } from "@/lib/env";

/**
 * Development helper for scripted checks (curl, end-to-end tests): signs in as an
 * existing user without the login form. It only exists under `next dev`, and the
 * caller must present the local signing secret (web/.data/secret.key or SESSION_SECRET),
 * so exposing a dev server through a tunnel doesn't open a way in.
 *
 *   curl -c jar "http://localhost:3000/api/dev/session?email=demo@loop.app&token=$(cat .data/secret.key)"
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const email = request.nextUrl.searchParams.get("email") ?? "";
  const secret = getSecret();
  const given = Buffer.from(token);
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new NextResponse(null, { status: 404 });
  }
  const db = await getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  if (!user) return NextResponse.json({ error: "No such user." }, { status: 404 });
  await createSession(user.id);
  return NextResponse.json({ ok: true });
}
