// The spot list behind the "Near a spot" map picker: pure helpers, so the component only wires
// them to clicks and drags. What they produce is what parseNearbyTrigger reads back.
import type { NearbySpot } from "@/lib/db/json-types";
import {
  NEARBY_DEFAULT_RADIUS,
  NEARBY_LABEL_MAX,
  NEARBY_MAX_RADIUS,
  NEARBY_MAX_SPOTS,
  NEARBY_MIN_RADIUS,
} from "./promotion-triggers";

export type LatLng = { latitude: number; longitude: number };

/** A spot while the owner is still placing it. `key` only keeps list rows and map handles paired. */
export type DraftSpot = LatLng & { key: string; label: string; radiusMeters: number };

/** The radius slider moves in these steps. */
export const NEARBY_RADIUS_STEP = 25;

/** Where the map starts when the business hasn't dropped its own pin. */
export const MAP_FALLBACK_CENTER: LatLng = { latitude: 49.2606, longitude: -123.246 };

/** About six decimals is 10 cm, plenty for a circle of at least 100 m. */
const COORDINATE_DECIMALS = 6;
const METERS_PER_DEGREE_LATITUDE = 111_320;

/** Leaflet hands back longitudes past ±180 once the map has been panned round the world. */
export function wrapLongitude(longitude: number): number {
  if (longitude >= -180 && longitude <= 180) return longitude;
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

/**
 * The copy of `longitude` (±360°) closest to `reference`, usually the map's centre. Spots are
 * stored wrapped to [-180, 180], but a map panned across 180° shows another copy of the world:
 * drawing each spot at its nearest copy keeps it where the owner clicked.
 */
export function nearestWorldCopy(longitude: number, reference: number): number {
  if (!Number.isFinite(longitude) || !Number.isFinite(reference)) return longitude;
  return longitude + 360 * Math.round((reference - longitude) / 360);
}

/** A point the server will accept, or null if it isn't one. */
export function normalizePoint(point: LatLng): LatLng | null {
  const { latitude } = point;
  const longitude = wrapLongitude(point.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90) return null;
  return { latitude, longitude };
}

/** Snaps a radius to the slider's steps, inside the range the phone can watch. */
export function clampRadius(value: number): number {
  if (!Number.isFinite(value)) return NEARBY_DEFAULT_RADIUS;
  const stepped = Math.round(value / NEARBY_RADIUS_STEP) * NEARBY_RADIUS_STEP;
  return Math.min(NEARBY_MAX_RADIUS, Math.max(NEARBY_MIN_RADIUS, stepped));
}

export function canAddSpot(spots: DraftSpot[]): boolean {
  return spots.length < NEARBY_MAX_SPOTS;
}

function nextKey(spots: DraftSpot[]): string {
  const used = spots.map((spot) => Number(/^spot-(\d+)$/.exec(spot.key)?.[1] ?? 0));
  return `spot-${Math.max(0, ...used) + 1}`;
}

/** Adds a spot at `point`. Returns the same list when it's already full or the point is off the map. */
export function addSpot(spots: DraftSpot[], point: LatLng, radiusMeters = NEARBY_DEFAULT_RADIUS, label = ""): DraftSpot[] {
  const at = normalizePoint(point);
  if (!at || !canAddSpot(spots)) return spots;
  return [...spots, { key: nextKey(spots), label: label.slice(0, NEARBY_LABEL_MAX), ...at, radiusMeters: clampRadius(radiusMeters) }];
}

export function moveSpot(spots: DraftSpot[], key: string, point: LatLng): DraftSpot[] {
  const at = normalizePoint(point);
  if (!at) return spots;
  return spots.map((spot) => (spot.key === key ? { ...spot, ...at } : spot));
}

export function resizeSpot(spots: DraftSpot[], key: string, radiusMeters: number): DraftSpot[] {
  return spots.map((spot) => (spot.key === key ? { ...spot, radiusMeters: clampRadius(radiusMeters) } : spot));
}

export function renameSpot(spots: DraftSpot[], key: string, label: string): DraftSpot[] {
  return spots.map((spot) => (spot.key === key ? { ...spot, label: label.slice(0, NEARBY_LABEL_MAX) } : spot));
}

export function removeSpot(spots: DraftSpot[], key: string): DraftSpot[] {
  return spots.filter((spot) => spot.key !== key);
}

/** Straight-line distance in metres; fine at the scale of a neighbourhood. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRadians = Math.PI / 180;
  const meanLatitude = ((a.latitude + b.latitude) / 2) * toRadians;
  const dx = (b.longitude - a.longitude) * Math.cos(meanLatitude) * METERS_PER_DEGREE_LATITUDE;
  const dy = (b.latitude - a.latitude) * METERS_PER_DEGREE_LATITUDE;
  return Math.hypot(dx, dy);
}

/** Whether a spot is already centred (within a few metres) on this point, e.g. the shop pin. */
export function hasSpotAt(spots: DraftSpot[], point: LatLng, toleranceMeters = 5): boolean {
  return spots.some((spot) => distanceMeters(spot, point) <= toleranceMeters);
}

/** "Koerner Library", or "Spot 2" when the owner left the name empty. */
export function spotName(spot: { label: string }, index: number): string {
  return spot.label.trim() || `Spot ${index + 1}`;
}

const round = (value: number) => Number(value.toFixed(COORDINATE_DECIMALS));

/** The hidden `spots` field: the JSON array parseNearbyTrigger expects. */
export function serializeSpots(spots: DraftSpot[]): string {
  return JSON.stringify(
    spots.map((spot) => ({
      label: spot.label.trim(),
      latitude: round(spot.latitude),
      longitude: round(spot.longitude),
      radiusMeters: spot.radiusMeters,
    })),
  );
}

/** Saved spots back into the shape the map draws. */
export function draftsFromSpots(spots: NearbySpot[]): DraftSpot[] {
  return spots.map((spot, index) => ({
    key: `spot-${index + 1}`,
    label: spot.label,
    latitude: spot.latitude,
    longitude: spot.longitude,
    radiusMeters: spot.radiusMeters,
  }));
}

/**
 * South-west and north-east corners that fit every circle (and any extra points, like the
 * shop pin), for framing a read-only map. Null when there's nothing to frame.
 */
export function boundsAround(spots: Array<LatLng & { radiusMeters: number }>, extra: LatLng[] = []): [LatLng, LatLng] | null {
  const boxes = [
    ...spots.map((spot) => ({ ...spot, radius: spot.radiusMeters })),
    ...extra.map((point) => ({ ...point, radius: 0 })),
  ];
  if (boxes.length === 0) return null;
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const box of boxes) {
    const dLat = box.radius / METERS_PER_DEGREE_LATITUDE;
    const dLng = box.radius / (METERS_PER_DEGREE_LATITUDE * Math.max(0.01, Math.cos((box.latitude * Math.PI) / 180)));
    south = Math.min(south, box.latitude - dLat);
    north = Math.max(north, box.latitude + dLat);
    west = Math.min(west, box.longitude - dLng);
    east = Math.max(east, box.longitude + dLng);
  }
  return [
    { latitude: Math.max(-90, south), longitude: west },
    { latitude: Math.min(90, north), longitude: east },
  ];
}
