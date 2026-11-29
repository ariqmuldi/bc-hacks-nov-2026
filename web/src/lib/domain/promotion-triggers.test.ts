import { describe, expect, it } from "vitest";
import { EVENT_OPTIONS, PROMOTION_EVENTS, describeWindow, parseEventTrigger, parseRecurringTrigger } from "./promotion-triggers";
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
