import { describe, expect, it } from "vitest";
import { timeZoneLabel } from "./time";

const NOW = new Date("2026-11-29T20:00:00Z");

describe("timeZoneLabel", () => {
  it("names the region, not the city in the zone id", () => {
    // Kelowna and Vancouver share America/Vancouver.
    expect(timeZoneLabel("America/Vancouver", NOW)).toBe("Pacific time");
    expect(timeZoneLabel("America/Edmonton", NOW)).toBe("Mountain time");
    expect(timeZoneLabel("America/Toronto", NOW)).toBe("Eastern time");
  });

  it("is the same in summer and winter", () => {
    expect(timeZoneLabel("America/Vancouver", new Date("2026-07-01T12:00:00Z"))).toBe("Pacific time");
    expect(timeZoneLabel("America/Vancouver", new Date("2026-12-01T12:00:00Z"))).toBe("Pacific time");
  });

  it("falls back to the city when the zone has no generic name", () => {
    expect(timeZoneLabel("Etc/UTC", NOW)).toBe("UTC time");
  });

  it("falls back to the zone id when Intl doesn't know the zone", () => {
    expect(timeZoneLabel("Mars/Olympus_Mons", NOW)).toBe("Olympus Mons time");
  });
});
