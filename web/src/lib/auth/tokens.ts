import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getSecret } from "@/lib/env";

function signature(body: string): Buffer {
  return createHmac("sha256", getSecret()).update(body).digest();
}

/** Signs a small JSON payload with an expiry. The result is safe to put in a cookie or URL. */
export function signToken(payload: Record<string, unknown>, maxAgeSeconds: number): string {
  const withExpiry = { ...payload, exp: Math.floor(Date.now() / 1000) + maxAgeSeconds };
  const body = Buffer.from(JSON.stringify(withExpiry)).toString("base64url");
  return [body, signature(body).toString("base64url")].join(".");
}

/** Returns the payload when the signature is valid and the token has not expired. */
export function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = signature(body);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { exp?: number };
    if (typeof payload.exp !== "number" || payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}
