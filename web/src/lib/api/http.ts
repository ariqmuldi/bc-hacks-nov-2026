import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import type { Db } from "@/lib/db/client";
import { devices } from "@/lib/db/schema";
import { consumerForDeviceToken } from "@/lib/services/cards";
import { HOUR_MS } from "@/lib/time";
import type { ApiErrorCode } from "./types";

const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  wallet_passes_unavailable: 404,
  conflict: 409,
  rate_limited: 429,
  server_error: 500,
};

/** A JSON success response. */
export function ok(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** The documented error envelope: `{ "error": { "code", "message" } }`. */
export function apiError(code: ApiErrorCode, message: string, headers?: Record<string, string>): Response {
  return Response.json(
    { error: { code, message } },
    { status: STATUS[code], headers: { "cache-control": "no-store", ...headers } },
  );
}

/** Thrown inside a handler to answer with an error envelope. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export type ApiCaller = { consumerId: string; deviceId: string };

export type ApiContext = { db: Db; now: Date; request: Request };
export type AuthedContext = ApiContext & { caller: ApiCaller };

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? match[1] : null;
}

/** The request's origin as the client sees it, used for absolute URLs in responses. */
export function requestBaseUrl(request: Request): string {
  const configured = process.env.APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return new URL(request.url).origin;
  const local = host.startsWith("localhost") || host.startsWith("127.") || /^\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(host);
  const proto = request.headers.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

async function run(handler: () => Promise<Response>): Promise<Response> {
  // Every API answer depends on live data, so never let one be prerendered at build time.
  // This stays outside the try block: during `next build` it rejects on purpose to stop
  // the prerender, and that signal has to reach Next instead of being logged as a failure.
  await connection();
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ApiError) return apiError(error.code, error.message, error.headers);
    console.error("[loop] API request failed", error);
    return apiError("server_error", "Something went wrong on our side. Try again.");
  }
}

/** Wraps a handler that needs no device token. */
export function publicRoute(request: Request, handler: (context: ApiContext) => Promise<Response>): Promise<Response> {
  return run(async () => handler({ db: await getDb(), now: new Date(), request }));
}

/** Wraps a handler that requires `Authorization: Bearer <deviceToken>`. */
export function authedRoute(
  request: Request,
  handler: (context: AuthedContext) => Promise<Response>,
): Promise<Response> {
  return run(async () => {
    const token = bearerToken(request);
    if (!token) throw new ApiError("unauthorized", "Send your device token as a Bearer token.");
    const db = await getDb();
    const caller = await consumerForDeviceToken(db, token);
    if (!caller) throw new ApiError("unauthorized", "This device isn't registered. Register it again.");
    const now = new Date();
    // Touch last-seen at most once an hour, so reads stay reads.
    await db
      .update(devices)
      .set({ lastSeenAt: now })
      .where(and(eq(devices.id, caller.deviceId), lt(devices.lastSeenAt, new Date(now.getTime() - HOUR_MS))));
    return handler({ db, now, request, caller });
  });
}

/** Parses a JSON object body; anything else is an invalid request. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError("invalid_request", "The request body must be JSON.");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError("invalid_request", "The request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}
