import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { tick } from "@/lib/services/scheduler";

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  // Without a secret this endpoint is only open on a local dev server.
  if (!secret) return process.env.NODE_ENV === "development";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Runs one pass of the automation engine. Schedule it every few minutes on platforms
 * where the in-process scheduler can't run (Vercel Cron sends the CRON_SECRET as a
 * bearer token automatically).
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await tick());
}
