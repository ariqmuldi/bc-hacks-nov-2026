import "server-only";
import { requestBaseUrl } from "./http";
import type { SerializeOptions } from "./serializers";

/** Reads optional `lat`/`lng` query parameters. Both must be valid for either to count. */
export function parseOrigin(url: URL): { latitude: number; longitude: number } | null {
  const lat = url.searchParams.get("lat");
  const lng = url.searchParams.get("lng");
  if (lat === null || lng === null || lat.trim() === "" || lng.trim() === "") return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

export function serializeOptions(
  request: Request,
  now: Date,
  origin: { latitude: number; longitude: number } | null = null,
): SerializeOptions {
  return { baseUrl: requestBaseUrl(request), now, origin };
}
