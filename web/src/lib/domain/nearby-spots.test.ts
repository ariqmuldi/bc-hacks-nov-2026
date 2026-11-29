import { describe, expect, it } from "vitest";
import {
  addSpot,
  boundsAround,
  canAddSpot,
  clampRadius,
  distanceMeters,
  draftsFromSpots,
  hasSpotAt,
  moveSpot,
  nearestWorldCopy,
  normalizePoint,
  removeSpot,
  renameSpot,
  resizeSpot,
  serializeSpots,
  spotName,
  wrapLongitude,
} from "./nearby-spots";
import type { DraftSpot } from "./nearby-spots";
import { NEARBY_MAX_SPOTS, parseNearbyTrigger } from "./promotion-triggers";

const koerner = { latitude: 49.266_3, longitude: -123.255_1 };
const nest = { latitude: 49.266_7, longitude: -123.249_8 };

function filled(count: number): DraftSpot[] {
  let spots: DraftSpot[] = [];
  for (let index = 0; index < count; index++) spots = addSpot(spots, { latitude: 49.26 + index / 1000, longitude: -123.25 });
  return spots;
}

describe("spot list", () => {
  it("adds spots with the default radius and unique keys", () => {
    const spots = addSpot(addSpot([], koerner), nest, 350, "The Nest");
    expect(spots).toEqual([
      { key: "spot-1", label: "", ...koerner, radiusMeters: 200 },
      { key: "spot-2", label: "The Nest", ...nest, radiusMeters: 350 },
    ]);
  });

  it("never reuses a key that is still on the list after a removal", () => {
    const spots = removeSpot(filled(3), "spot-1");
    const next = addSpot(spots, nest);
    expect(next.map((spot) => spot.key)).toEqual(["spot-2", "spot-3", "spot-4"]);
  });

  it(`stops at ${NEARBY_MAX_SPOTS} spots and returns the same list`, () => {
    const full = filled(NEARBY_MAX_SPOTS);
    expect(full).toHaveLength(NEARBY_MAX_SPOTS);
    expect(canAddSpot(full)).toBe(false);
    expect(addSpot(full, koerner)).toBe(full);
    expect(canAddSpot(removeSpot(full, "spot-3"))).toBe(true);
  });

  it("refuses points that aren't on the map", () => {
    expect(addSpot([], { latitude: Number.NaN, longitude: 0 })).toEqual([]);
    expect(addSpot([], { latitude: 91, longitude: 0 })).toEqual([]);
    const spots = addSpot([], koerner);
    expect(moveSpot(spots, "spot-1", { latitude: -95, longitude: 0 })).toBe(spots);
  });

  it("wraps longitudes from a map panned round the world", () => {
    expect(wrapLongitude(-123.25)).toBe(-123.25);
    expect(wrapLongitude(180)).toBe(180);
    expect(wrapLongitude(236.75)).toBeCloseTo(-123.25, 9);
    expect(wrapLongitude(-483.25)).toBeCloseTo(-123.25, 9);
    expect(normalizePoint({ latitude: 49.26, longitude: 596.75 })?.longitude).toBeCloseTo(-123.25, 9);
    expect(addSpot([], { latitude: 49.26, longitude: 236.75 })[0].longitude).toBeCloseTo(-123.25, 9);
  });

  it("moves, renames, resizes and removes only the spot asked for", () => {
    const spots = filled(2);
    const moved = moveSpot(spots, "spot-2", nest);
    expect(moved[1]).toMatchObject(nest);
    expect(moved[0]).toBe(spots[0]);
    expect(renameSpot(spots, "spot-1", "x".repeat(60))[0].label).toHaveLength(40);
    expect(resizeSpot(spots, "spot-1", 990)[0].radiusMeters).toBe(1000);
    expect(removeSpot(spots, "spot-1").map((spot) => spot.key)).toEqual(["spot-2"]);
    expect(removeSpot(spots, "missing")).toEqual(spots);
  });

  it("snaps the radius to 25 m steps between 100 and 1000", () => {
    expect(clampRadius(212)).toBe(200);
    expect(clampRadius(213)).toBe(225);
    expect(clampRadius(0)).toBe(100);
    expect(clampRadius(-50)).toBe(100);
    expect(clampRadius(5000)).toBe(1000);
    expect(clampRadius(Number.NaN)).toBe(200);
  });

  it("names spots the owner left blank by their place in the list", () => {
    expect(spotName({ label: "  " }, 1)).toBe("Spot 2");
    expect(spotName({ label: "Bus loop" }, 0)).toBe("Bus loop");
  });

  it("knows when a spot already sits on a point", () => {
    const spots = addSpot([], koerner);
    expect(hasSpotAt(spots, koerner)).toBe(true);
    expect(hasSpotAt(spots, nest)).toBe(false);
    expect(distanceMeters(koerner, nest)).toBeGreaterThan(350);
    expect(distanceMeters(koerner, nest)).toBeLessThan(420);
  });
});

describe("serializeSpots", () => {
  it("writes what parseNearbyTrigger reads back", () => {
    let spots = addSpot(addSpot([], { latitude: 49.266_312_345_67, longitude: -123.255_1 }, 275, "  Koerner  "), nest);
    spots = renameSpot(spots, "spot-2", "");
    const json = serializeSpots(spots);
    expect(JSON.parse(json)).toEqual([
      { label: "Koerner", latitude: 49.266_312, longitude: -123.255_1, radiusMeters: 275 },
      { label: "", ...nest, radiusMeters: 200 },
    ]);
    const parsed = parseNearbyTrigger(
      (name) => (name === "spots" ? json : name === "nearbyHours" ? "any" : null),
      () => [],
    );
    expect(parsed.ok && parsed.data.trigger).toEqual({
      type: "nearby",
      activeHours: null,
      spots: [
        { id: "s1", label: "Koerner", latitude: 49.266_312, longitude: -123.255_1, radiusMeters: 275 },
        { id: "s2", label: "", ...nest, radiusMeters: 200 },
      ],
    });
  });

  it("writes an empty list, which the server turns into a field error", () => {
    expect(serializeSpots([])).toBe("[]");
    expect(parseNearbyTrigger((name) => (name === "spots" ? "[]" : null), () => [])).toEqual({
      ok: false,
      fields: { spots: "Drop at least one spot on the map." },
    });
  });

  it("round-trips saved spots for the read-only map", () => {
    expect(draftsFromSpots([{ id: "s1", label: "Nest", ...nest, radiusMeters: 300 }])).toEqual([
      { key: "spot-1", label: "Nest", ...nest, radiusMeters: 300 },
    ]);
  });
});

describe("boundsAround", () => {
  it("frames every circle including its radius, plus extra points", () => {
    const bounds = boundsAround([{ ...koerner, radiusMeters: 1000 }], [{ latitude: 49.2, longitude: -123.1 }]);
    expect(bounds).not.toBeNull();
    const [southWest, northEast] = bounds ?? [koerner, koerner];
    expect(southWest.latitude).toBeCloseTo(49.2, 6);
    expect(northEast.longitude).toBeCloseTo(-123.1, 6);
    expect(northEast.latitude).toBeCloseTo(koerner.latitude + 1000 / 111_320, 6);
    expect(southWest.longitude).toBeLessThan(koerner.longitude - 0.0135);
  });

  it("is null with nothing to frame", () => {
    expect(boundsAround([])).toBeNull();
  });
});

describe("nearestWorldCopy", () => {
  it("leaves a longitude alone when it's already on the map's world", () => {
    expect(nearestWorldCopy(-123.25, -123)).toBe(-123.25);
    expect(nearestWorldCopy(179, -179)).toBeCloseTo(-181, 9);
  });

  it("draws a spot just past the antimeridian next to where it was clicked", () => {
    // The map is centred just west of 180°, the owner clicks just east of it: stored as -179.9.
    const stored = normalizePoint({ latitude: 0, longitude: 180.1 });
    expect(stored?.longitude).toBeCloseTo(-179.9, 9);
    expect(nearestWorldCopy(stored?.longitude ?? 0, 179.9)).toBeCloseTo(180.1, 9);
  });

  it("follows a map that has been panned several worlds away", () => {
    expect(nearestWorldCopy(-123.25, 600)).toBeCloseTo(596.75, 9);
    expect(nearestWorldCopy(10, -710)).toBeCloseTo(-710, 9);
  });

  it("keeps the shop and spots together on a read-only map that straddles 180°", () => {
    const spots = [
      { latitude: 0, longitude: 179.95, radiusMeters: 100 },
      { latitude: 0, longitude: -179.95, radiusMeters: 100 },
    ];
    const reference = spots[0].longitude;
    const drawn = spots.map((spot) => ({ ...spot, longitude: nearestWorldCopy(spot.longitude, reference) }));
    const bounds = boundsAround(drawn);
    expect(bounds?.[0].longitude).toBeGreaterThan(179.9);
    expect(bounds?.[1].longitude).toBeLessThan(180.1);
  });
});
