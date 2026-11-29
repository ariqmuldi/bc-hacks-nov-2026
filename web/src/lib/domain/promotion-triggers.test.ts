import { describe, expect, it } from "vitest";
import {
  EVENT_OPTIONS,
  NEARBY_DEFAULTS,
  PROMOTION_EVENTS,
  describeWindow,
  isInWeeklyWindow,
  parseEventTrigger,
  parseNearbyTrigger,
  parseRecurringTrigger,
} from "./promotion-triggers";
import { campaignGroup, nextWindowStart, perkGroup } from "./promotions";

const getter = (values: Record<string, string>) => (name: string) => values[name] ?? null;
const lists = (values: Record<string, string[]>) => (name: string) => values[name] ?? [];

describe("parseEventTrigger", () => {
  it("builds a trigger with the starter's priority and cooldown", () => {
    expect(parseEventTrigger(getter({ event: "at_risk" }))).toEqual({
      ok: true,
      data: { trigger: { type: "at_risk" }, priority: 70, cooldownDays: 30 },
    });
  });

  it("reads the event's number", () => {
    const result = parseEventTrigger(getter({ event: "lapsed", days: "45" }));
    expect(result).toMatchObject({ ok: true, data: { trigger: { type: "lapsed", days: 45 } } });
  });

  it("rejects a number outside the event's range", () => {
    expect(parseEventTrigger(getter({ event: "stamps_from_reward", remaining: "4" }))).toEqual({
      ok: false,
      fields: { remaining: "Enter a whole number from 1 to 3." },
    });
    expect(parseEventTrigger(getter({ event: "visit_milestone", visits: "ten" }))).toMatchObject({ ok: false });
  });

  it("refuses card-update and manual triggers", () => {
    for (const event of ["joined", "reward_earned", "manual", ""]) {
      expect(parseEventTrigger(getter({ event }))).toEqual({ ok: false, fields: { event: "Pick what should set it off." } });
    }
  });

  it("parses every listed event with its default", () => {
    for (const event of PROMOTION_EVENTS) {
      const param = EVENT_OPTIONS[event].param;
      const values: Record<string, string> = { event };
      if (param) values[param.name] = String(param.defaultValue);
      const result = parseEventTrigger(getter(values));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.trigger.type).toBe(event);
    }
  });
});

describe("parseRecurringTrigger", () => {
  it("builds a time window with sorted, unique days", () => {
    const result = parseRecurringTrigger(getter({ startHour: "14", endHour: "16" }), lists({ weekdays: ["4", "2", "4"] }));
    expect(result).toEqual({
      ok: true,
      data: { trigger: { type: "time_window", weekdays: [2, 4], startHour: 14, endHour: 16 }, priority: 40, cooldownDays: 1 },
    });
  });

  it("allows a window that runs to midnight", () => {
    const result = parseRecurringTrigger(getter({ startHour: "20", endHour: "24" }), lists({ weekdays: ["5"] }));
    expect(result).toMatchObject({ ok: true, data: { trigger: { startHour: 20, endHour: 24 } } });
  });

  it("needs a day and an end after the start", () => {
    const result = parseRecurringTrigger(getter({ startHour: "16", endHour: "14" }), lists({ weekdays: ["9"] }));
    expect(result).toEqual({
      ok: false,
      fields: { weekdays: "Pick at least one day.", endHour: "End after it starts, on the same day." },
    });
  });
});

describe("campaignGroup", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  const base = { kind: "broadcast" as const, messageKind: "marketing" as const, sentAt: null, conversionWindowDays: 7 };

  it("keeps a sent broadcast listed while its results are still coming in", () => {
    const sentAt = new Date("2026-11-15T12:00:00Z");
    expect(campaignGroup({ ...base, status: "sent", sentAt }, now)).toBe("measuring");
    expect(campaignGroup({ ...base, status: "sent", sentAt, conversionWindowDays: 3 }, now)).toBe("past");
  });

  it("groups by status, and card updates on their own", () => {
    expect(campaignGroup({ ...base, kind: "automation", status: "active" }, now)).toBe("running");
    expect(campaignGroup({ ...base, kind: "automation", status: "paused" }, now)).toBe("off");
    expect(campaignGroup({ ...base, status: "scheduled" }, now)).toBe("scheduled");
    expect(campaignGroup({ ...base, status: "draft" }, now)).toBe("draft");
    expect(campaignGroup({ ...base, status: "archived" }, now)).toBe("past");
    expect(campaignGroup({ ...base, kind: "automation", status: "active", messageKind: "transactional" }, now)).toBe("card_update");
  });

  it("maps perks by their window", () => {
    expect(perkGroup("active")).toBe("running");
    expect(perkGroup("scheduled")).toBe("scheduled");
    expect(perkGroup("ended")).toBe("past");
  });
});

describe("nextWindowStart", () => {
  const tz = "America/Vancouver";
  // Wednesday Nov 18 2026, 12:00 in Vancouver.
  const wednesdayNoon = new Date("2026-11-18T20:00:00.000Z");

  it("finds the next opening, later this week", () => {
    const next = nextWindowStart({ weekdays: [2, 4], startHour: 14, endHour: 16 }, wednesdayNoon, tz);
    expect(next).toEqual({ at: new Date("2026-11-19T22:00:00.000Z"), running: false });
  });

  it("finds a window later today, or says one is open now", () => {
    expect(nextWindowStart({ weekdays: [3], startHour: 14, endHour: 16 }, wednesdayNoon, tz)).toEqual({
      at: new Date("2026-11-18T22:00:00.000Z"),
      running: false,
    });
    expect(nextWindowStart({ weekdays: [3], startHour: 11, endHour: 13 }, wednesdayNoon, tz)).toEqual({ at: wednesdayNoon, running: true });
  });

  it("wraps to next week once today's window has closed", () => {
    const next = nextWindowStart({ weekdays: [3], startHour: 8, endHour: 10 }, wednesdayNoon, tz);
    expect(next).toEqual({ at: new Date("2026-11-25T16:00:00.000Z"), running: false });
  });
});

describe("describeWindow", () => {
  const hour = (value: number) => `${value}h`;

  it("names the days", () => {
    expect(describeWindow({ weekdays: [2, 4], startHour: 14, endHour: 16 }, hour)).toBe("Tue and Thu, 14h–16h");
    expect(describeWindow({ weekdays: [1, 2, 3, 4, 5], startHour: 7, endHour: 9 }, hour)).toBe("Weekdays, 7h–9h");
    expect(describeWindow({ weekdays: [0, 1, 2, 3, 4, 5, 6], startHour: 20, endHour: 24 }, hour)).toBe("Every day, 20h–0h");
  });
});

describe("parseNearbyTrigger", () => {
  const spot = { label: "Koerner Library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200 };
  const form = (spots: unknown, extra: Record<string, string> = {}) =>
    getter({ spots: JSON.stringify(spots), nearbyHours: "any", ...extra });

  it("builds a nearby trigger with numbered spots and no hours", () => {
    expect(parseNearbyTrigger(form([spot, { ...spot, label: "", latitude: 49.26 }]), lists({}))).toEqual({
      ok: true,
      data: {
        ...NEARBY_DEFAULTS,
        trigger: {
          type: "nearby",
          spots: [
            { id: "s1", ...spot },
            { id: "s2", label: "", latitude: 49.26, longitude: -123.255, radiusMeters: 200 },
          ],
          activeHours: null,
        },
      },
    });
  });

  it("trims labels and rounds the radius", () => {
    const result = parseNearbyTrigger(form([{ ...spot, label: "  Bus loop  ", radiusMeters: 250.6 }]), lists({}));
    expect(result).toMatchObject({ ok: true, data: { trigger: { spots: [{ label: "Bus loop", radiusMeters: 251 }] } } });
  });

  it("reads active hours with the weekly picker's fields", () => {
    const result = parseNearbyTrigger(
      form([spot], { nearbyHours: "window", startHour: "14", endHour: "18" }),
      lists({ weekdays: ["5", "1"] }),
    );
    expect(result).toMatchObject({
      ok: true,
      data: { trigger: { activeHours: { weekdays: [1, 5], startHour: 14, endHour: 18 } } },
    });
  });

  it("passes on the weekly picker's errors", () => {
    const result = parseNearbyTrigger(form([spot], { nearbyHours: "window", startHour: "14", endHour: "9" }), lists({}));
    expect(result).toEqual({
      ok: false,
      fields: { weekdays: "Pick at least one day.", endHour: "End after it starts, on the same day." },
    });
  });

  it("asks for at least one spot", () => {
    expect(parseNearbyTrigger(form([]), lists({}))).toEqual({
      ok: false,
      fields: { spots: "Drop at least one spot on the map." },
    });
    expect(parseNearbyTrigger(getter({ spots: "not json" }), lists({}))).toMatchObject({ ok: false });
  });

  it("limits how many spots one promotion watches", () => {
    const six = Array.from({ length: 6 }, () => spot);
    expect(parseNearbyTrigger(form(six), lists({}))).toEqual({
      ok: false,
      fields: { spots: "Use 5 spots or fewer. Phones can only watch a few places at once." },
    });
  });

  it("rejects a radius phones can't detect or that covers a whole neighbourhood", () => {
    for (const radiusMeters of [50, 1500, Number.NaN]) {
      expect(parseNearbyTrigger(form([{ ...spot, radiusMeters }]), lists({}))).toEqual({
        ok: false,
        fields: { spots: "Each circle needs a radius from 100 to 1000 m." },
      });
    }
  });

  it("rejects coordinates off the map and overlong labels", () => {
    expect(parseNearbyTrigger(form([{ ...spot, latitude: 91 }]), lists({}))).toEqual({
      ok: false,
      fields: { spots: "One of the spots isn't on the map. Drop it again." },
    });
    expect(parseNearbyTrigger(form([{ ...spot, label: "x".repeat(41) }]), lists({}))).toEqual({
      ok: false,
      fields: { spots: "Keep spot names under 40 characters." },
    });
  });
});

describe("isInWeeklyWindow", () => {
  const window = { weekdays: [2], startHour: 14, endHour: 18 };
  // Tuesday 2026-12-01 in Vancouver (UTC-8).
  const at = (hour: number) => new Date(Date.UTC(2026, 11, 1, hour + 8, 30));

  it("is true inside the hours on a listed day, in the business's time zone", () => {
    expect(isInWeeklyWindow(window, at(14), "America/Vancouver")).toBe(true);
    expect(isInWeeklyWindow(window, at(17), "America/Vancouver")).toBe(true);
  });

  it("is false outside the hours or on another day", () => {
    expect(isInWeeklyWindow(window, at(13), "America/Vancouver")).toBe(false);
    expect(isInWeeklyWindow(window, at(18), "America/Vancouver")).toBe(false);
    expect(isInWeeklyWindow({ ...window, weekdays: [3] }, at(15), "America/Vancouver")).toBe(false);
  });

  it("treats end hour 24 as midnight", () => {
    expect(isInWeeklyWindow({ weekdays: [2], startHour: 20, endHour: 24 }, at(23), "America/Vancouver")).toBe(true);
  });
});
