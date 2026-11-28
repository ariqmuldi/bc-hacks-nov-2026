import "server-only";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { sign, verifySignature } from "@/lib/crypto";
import { dataDir, env } from "@/lib/env";

// Files live on local disk under the data folder, addressed by keys such as
// `cr_abc/assets/as_123/source.mp4`. The first segment is always the owning
// creator, which is what the file route checks access against.

const KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_\-./]*$/;

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key) && !key.split("/").some((part) => part === ".." || part === "." || part === "");
}

function root(): string {
  return path.join(dataDir(), "storage");
}

/** Absolute path of a stored file on this machine. */
export function pathFor(key: string): string {
  if (!isValidKey(key)) throw new Error(`Invalid storage key: ${key}`);
  return path.join(root(), key);
}

export async function writeFile(key: string, data: Buffer | string): Promise<void> {
  const target = pathFor(key);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, data);
}

/** Moves a finished local file (a render, a thumbnail) into storage. */
export async function moveIn(key: string, sourcePath: string): Promise<void> {
  const target = pathFor(key);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  try {
    await fsp.rename(sourcePath, target);
  } catch {
    await fsp.copyFile(sourcePath, target);
    await fsp.rm(sourcePath, { force: true });
  }
}

export async function copyIn(key: string, sourcePath: string): Promise<void> {
  const target = pathFor(key);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.copyFile(sourcePath, target);
}

export async function fileSize(key: string): Promise<number | null> {
  try {
    return (await fsp.stat(pathFor(key))).size;
  } catch {
    return null;
  }
}

export async function removePrefix(prefix: string): Promise<void> {
  await fsp.rm(pathFor(prefix), { recursive: true, force: true });
}

/** A scratch folder for one job. The caller removes it when done. */
export async function makeWorkDir(name: string): Promise<string> {
  const dir = path.join(dataDir(), "tmp", `${name}-${Date.now().toString(36)}`);
  await fsp.mkdir(dir, { recursive: true });
  return dir;
}

export function openWriteStream(key: string): fs.WriteStream {
  const target = pathFor(key);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  return fs.createWriteStream(target);
}

/** URL for use inside the app. The file route checks the session against the key's owner. */
export function appUrl(key: string | null | undefined): string | null {
  return key ? `/api/files/${key}` : null;
}

/**
 * A time-limited URL that needs no session, for Instagram to download a reel from.
 * Returns null when this machine has no public address (set PUBLIC_BASE_URL).
 */
export function publicUrl(key: string, ttlSeconds = 60 * 60 * 6): string | null {
  const base = env.publicBaseUrl;
  if (!base) return null;
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `${base}/api/files/${key}?exp=${expires}&sig=${sign(`${key}:${expires}`)}`;
}

export function verifyPublicUrl(key: string, expires: string | null, signature: string | null): boolean {
  if (!expires || !signature) return false;
  const until = Number(expires);
  if (!Number.isFinite(until) || until < Date.now() / 1000) return false;
  return verifySignature(`${key}:${expires}`, signature);
}

const CONTENT_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".json": "application/json",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
};

export function contentTypeFor(key: string): string {
  return CONTENT_TYPES[path.extname(key).toLowerCase()] ?? "application/octet-stream";
}
