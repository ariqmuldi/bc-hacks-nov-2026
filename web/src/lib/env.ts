import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Folder for the embedded database and generated dev secrets. Git-ignored. */
export function dataDir(...parts: string[]): string {
  // The ignore comments keep the bundler from treating this runtime-only folder as
  // something to trace into the build output.
  const root = process.env.LOOP_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
  const dir = path.join(/*turbopackIgnore: true*/ root, ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

let cachedSecret: string | undefined;

/**
 * Key for signing session cookies and tap codes. Uses SESSION_SECRET when set.
 * Otherwise a random key is generated once and kept in the data folder, so a
 * fresh checkout works without any configuration.
 */
export function getSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 16) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }
  try {
    const file = path.join(dataDir(), "secret.key");
    if (fs.existsSync(file)) {
      cachedSecret = fs.readFileSync(file, "utf8").trim();
    } else {
      cachedSecret = randomBytes(32).toString("hex");
      fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
    }
    return cachedSecret;
  } catch {
    throw new Error(
      "SESSION_SECRET is not set and no secret could be stored on disk. Set SESSION_SECRET (16+ characters).",
    );
  }
}

export function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw === "1" || raw.toLowerCase() === "true" || raw.toLowerCase() === "yes";
}

/** Decodes a base64 env var to text; returns null when unset or empty. */
export function envBase64(name: string): string | null {
  const raw = process.env[name];
  if (!raw) return null;
  return Buffer.from(raw, "base64").toString("utf8");
}

export const isProduction = process.env.NODE_ENV === "production";
