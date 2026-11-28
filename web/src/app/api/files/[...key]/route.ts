import fs from "node:fs";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { getCurrentCreator } from "@/lib/auth/session";
import { contentTypeFor, isValidKey, pathFor, verifyPublicUrl } from "@/lib/storage";

// Serves stored clips, renders and thumbnails. Access needs either the owner's
// session or a signed, time-limited link (which is what Instagram is given).
export async function GET(request: NextRequest, context: RouteContext<"/api/files/[...key]">) {
  const { key: parts } = await context.params;
  const key = parts.join("/");
  if (!isValidKey(key)) return new Response("Not found", { status: 404 });

  const params = request.nextUrl.searchParams;
  const signed = verifyPublicUrl(key, params.get("exp"), params.get("sig"));
  if (!signed) {
    const creator = await getCurrentCreator();
    if (!creator || parts[0] !== creator.id) return new Response("Not found", { status: 404 });
  }

  const filePath = pathFor(key);
  let size: number;
  try {
    size = (await fs.promises.stat(filePath)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const headers = new Headers({
    "content-type": contentTypeFor(key),
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=3600",
  });

  const range = request.headers.get("range");
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (match && (match[1] || match[2])) {
    let start = match[1] ? Number(match[1]) : size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) {
      headers.set("content-range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(end - start + 1));
    const stream = Readable.toWeb(fs.createReadStream(filePath, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers });
  }

  headers.set("content-length", String(size));
  const stream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
  return new Response(stream, { status: 200, headers });
}
