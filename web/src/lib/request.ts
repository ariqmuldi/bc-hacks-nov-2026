import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";

/**
 * The current time, for server components. Reading the clock is only allowed at
 * request time (not while prerendering), so this waits for the request first. Public
 * pages that don't go through the auth helpers should call this before using dates
 * or touching the database.
 */
export async function requestNow(): Promise<Date> {
  await connection();
  return new Date();
}

/**
 * The public origin of this deployment, e.g. "https://loop.example". Links baked into
 * wallet passes and QR codes must be reachable from a customer's phone, so APP_URL
 * wins when set; otherwise the origin of the current request is used.
 */
export async function getBaseUrl(): Promise<string> {
  const configured = process.env.APP_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Best-effort client address for rate limiting. */
export async function getClientIp(): Promise<string> {
  const list = await headers();
  return list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "local";
}

export async function getUserAgent(): Promise<string> {
  return (await headers()).get("user-agent") ?? "";
}

export type Platform = "ios" | "android" | "desktop";

export function platformFromUserAgent(userAgent: string): Platform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}
