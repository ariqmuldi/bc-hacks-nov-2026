import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type { NextRequest } from "next/server";
import { getCurrentCreator } from "@/lib/auth/session";
import { isVideoFilename, newAssetLocation, registerAsset, safeFilename } from "@/lib/services/assets";
import { getProject } from "@/lib/services/projects";
import { openWriteStream, removePrefix } from "@/lib/storage";

const MAX_BYTES = 2 * 1024 * 1024 * 1024;

// Receives one clip as the raw request body and streams it straight to
// storage, so large phone videos never sit in memory. A route handler rather
// than a Server Action because actions cap the body at 1 MB.
export async function POST(request: NextRequest) {
  const creator = await getCurrentCreator();
  if (!creator) return Response.json({ error: "Sign in first." }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const projectId = params.get("projectId") ?? "";
  const filename = safeFilename(params.get("filename") ?? "");
  const project = await getProject(creator.id, projectId);
  if (!project) return Response.json({ error: "Project not found." }, { status: 404 });
  if (!isVideoFilename(filename)) {
    return Response.json({ error: "Upload MP4, MOV, M4V or WebM video files." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return Response.json({ error: "That file is larger than 2 GB." }, { status: 413 });
  }
  if (!request.body) return Response.json({ error: "The upload was empty." }, { status: 400 });

  const location = newAssetLocation(creator.id, filename);
  const target = openWriteStream(location.storageKey);
  try {
    await pipeline(Readable.fromWeb(request.body as unknown as NodeReadableStream), target);
  } catch {
    await removePrefix(`${creator.id}/assets/${location.assetId}`);
    return Response.json({ error: "The upload was interrupted." }, { status: 400 });
  }
  if (target.bytesWritten === 0) {
    await removePrefix(`${creator.id}/assets/${location.assetId}`);
    return Response.json({ error: "The upload was empty." }, { status: 400 });
  }

  await registerAsset({
    ...location,
    creatorId: creator.id,
    projectId: project.id,
    filename,
    sizeBytes: target.bytesWritten,
  });
  return Response.json({ assetId: location.assetId });
}
