import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/domain/defaults";
import { csvCell, csvRow } from "./csv";
import {
  describeProgramChanges,
  describeProgramImpact,
  parseGuardrailsForm,
  parseOfferForm,
  parseProfileForm,
  parseProgramForm,
} from "./setup-forms";
import type { ProgramFormValues } from "./setup-forms";
import {
  extractScanCode,
  offerStatus,
  parseDollars,
  parseHoursForm,
  parseLocalDateTime,
} from "./staff-utils";

const getter = (values: Record<string, string>) => (name: string) => (name in values ? values[name] : null);

describe("extractScanCode", () => {
  it("accepts the code in any casing or spacing, with or without the prefix", () => {
    expect(extractScanCode("LP-7K2M-9QXD")).toBe("LP-7K2M-9QXD");
    expect(extractScanCode(" lp7k2m9qxd ")).toBe("LP-7K2M-9QXD");
    expect(extractScanCode("7k2m 9qxd")).toBe("LP-7K2M-9QXD");
  });

  it("finds a code inside a longer scan result", () => {
    expect(extractScanCode("https://loop.example/scan?code=LP-7K2M-9QXD&x=1")).toBe("LP-7K2M-9QXD");
  });

  it("rejects text that isn't a card code", () => {
    expect(extractScanCode("Maya")).toBeNull();
    expect(extractScanCode("LP-0000-1111")).toBeNull();
    expect(extractScanCode("")).toBeNull();
  });
});

describe("parseDollars", () => {
  it("reads amounts as cents", () => {
    expect(parseDollars("12.50")).toBe(1250);
    expect(parseDollars("$7")).toBe(700);
    expect(parseDollars("1,200.5")).toBe(120050);
    expect(parseDollars("0.07")).toBe(7);
  });

  it("tells empty from invalid", () => {
    expect(parseDollars("")).toBeNull();
    expect(parseDollars("  ")).toBeNull();
    expect(parseDollars("abc")).toBeUndefined();
    expect(parseDollars("-5")).toBeUndefined();
    expect(parseDollars("1.234")).toBeUndefined();
  });
});

describe("parseHoursForm", () => {
  const open = (extra: Record<string, string> = {}) => {
    const values: Record<string, string> = {};
    for (let day = 0; day < 7; day++) {
      values[`hours.${day}.opens`] = "07:00";
      values[`hours.${day}.closes`] = "18:00";
    }
    return { ...values, ...extra };
  };

  it("reads seven days, Sunday first, and honors the closed box", () => {
    const result = parseHoursForm(getter(open({ "hours.0.closed": "on", "hours.6.opens": "", "hours.6.closes": "" })));
    expect(result.error).toBeNull();
    expect(result.hours).toHaveLength(7);
    expect(result.hours[0]).toEqual({ opens: null, closes: null });
    expect(result.hours[1]).toEqual({ opens: "07:00", closes: "18:00" });
    expect(result.hours[6]).toEqual({ opens: null, closes: null });
  });

  it("allows closing after midnight but not a missing or equal time", () => {
    expect(parseHoursForm(getter(open({ "hours.5.opens": "18:00", "hours.5.closes": "02:00" }))).error).toBeNull();
    expect(parseHoursForm(getter(open({ "hours.2.closes": "" }))).error).toMatch(/opening and a closing time/);
    expect(parseHoursForm(getter(open({ "hours.2.closes": "07:00" }))).error).toMatch(/can't be the same/);
  });
});

describe("offers", () => {
  const now = new Date("2026-11-28T20:00:00.000Z"); // noon in Vancouver
  const base = {
    title: "Double stamps week",
    description: "Earn 2 stamps on every visit this week.",
    kind: "double_stamps",
    value: "0",
    startsAt: "",
    endsAt: "2026-12-05T18:00",
    limitPerCard: "5",
  };

  it("reads start and end in the business's time zone", () => {
    const result = parseOfferForm(getter(base), "America/Vancouver", now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.startsAt).toEqual(now);
    // 6pm Pacific Standard Time is 02:00 UTC the next day.
    expect(result.data.endsAt?.toISOString()).toBe("2026-12-06T02:00:00.000Z");
    expect(result.data.value).toBe(0);
  });

  it("requires a sensible value only for the kinds that have one", () => {
    const bonus = parseOfferForm(getter({ ...base, kind: "bonus_stamps", value: "9" }), "America/Vancouver", now);
    expect(bonus).toMatchObject({ ok: false, fields: { value: expect.stringContaining("1 to 5") } });
    const percent = parseOfferForm(getter({ ...base, kind: "percent_off", value: "15" }), "America/Vancouver", now);
    expect(percent.ok && percent.data.value).toBe(15);
    const free = parseOfferForm(getter({ ...base, kind: "free_item", value: "77" }), "America/Vancouver", now);
    expect(free.ok && free.data.value).toBe(0);
  });

  it("rejects an end in the past or before the start, and unknown kinds", () => {
    const past = parseOfferForm(getter({ ...base, endsAt: "2026-11-27T09:00" }), "America/Vancouver", now);
    expect(past).toMatchObject({ ok: false, fields: { endsAt: expect.any(String) } });
    const backwards = parseOfferForm(
      getter({ ...base, startsAt: "2026-12-10T09:00", endsAt: "2026-12-09T09:00" }),
      "America/Vancouver",
      now,
    );
    expect(backwards.ok).toBe(false);
    expect(parseOfferForm(getter({ ...base, kind: "free_money" }), "America/Vancouver", now).ok).toBe(false);
  });

  it("classifies offers as running, scheduled or ended", () => {
    const day = 86_400_000;
    const at = (offset: number) => new Date(now.getTime() + offset * day);
    expect(offerStatus({ active: true, startsAt: at(-1), endsAt: at(1) }, now)).toBe("active");
    expect(offerStatus({ active: true, startsAt: at(-1), endsAt: null }, now)).toBe("active");
    expect(offerStatus({ active: true, startsAt: at(1), endsAt: at(2) }, now)).toBe("scheduled");
    expect(offerStatus({ active: true, startsAt: at(-3), endsAt: at(-1) }, now)).toBe("ended");
    expect(offerStatus({ active: false, startsAt: at(-1), endsAt: at(1) }, now)).toBe("ended");
  });

  it("parses datetime-local values", () => {
    expect(parseLocalDateTime("2026-12-05T18:30")).toEqual({ year: 2026, month: 12, day: 5, hour: 18, minute: 30 });
    expect(parseLocalDateTime("2026-13-05T18:30")).toBeNull();
    expect(parseLocalDateTime("tomorrow")).toBeNull();
  });
});

describe("profile form", () => {
  const hours: Record<string, string> = {};
  for (let day = 0; day < 7; day++) {
    hours[`hours.${day}.opens`] = "08:00";
    hours[`hours.${day}.closes`] = "17:00";
  }
  const base = {
    name: "The Library Café",
    category: "coffee",
    tagline: "Slow-bar espresso",
    description: "",
    address: "1958 Main Mall",
    city: "Vancouver, BC",
    latitude: "49.2676",
    longitude: "-123.2529",
    phone: "",
    website: "librarycafe.example",
    avgOrderValue: "6.75",
    ...hours,
  };

  it("normalizes a valid profile", () => {
    const result = parseProfileForm(getter(base));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.avgOrderValueCents).toBe(675);
    expect(result.data.website).toBe("https://librarycafe.example/");
    expect(result.data.phone).toBeNull();
    expect(result.data.latitude).toBeCloseTo(49.2676);
    expect(result.data.hours).toHaveLength(7);
  });

  it("lets the map pin be cleared but not half-filled", () => {
    const cleared = parseProfileForm(getter({ ...base, latitude: "", longitude: "" }));
    expect(cleared.ok && cleared.data.latitude).toBeNull();
    const half = parseProfileForm(getter({ ...base, longitude: "" }));
    expect(half).toMatchObject({ ok: false, fields: { longitude: expect.any(String) } });
    const outOfRange = parseProfileForm(getter({ ...base, latitude: "123" }));
    expect(outOfRange).toMatchObject({ ok: false, fields: { latitude: expect.any(String) } });
  });

  it("reports every problem at once", () => {
    const result = parseProfileForm(
      getter({ ...base, name: "X", category: "casino", website: "not a site", avgOrderValue: "0" }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fields).sort()).toEqual(["avgOrderValue", "category", "name", "website"]);
  });
});

describe("messaging limits form", () => {
  const base = {
    marketingCapPerWeek: "2",
    quietHoursStart: "21",
    quietHoursEnd: "9",
    holdoutPercent: "10",
    conversionWindowDays: "7",
    removalPausePercent: "2",
    showPoweredBy: "on",
  };

  it("keeps values inside the platform's limits", () => {
    const ok = parseGuardrailsForm(getter(base), DEFAULT_SETTINGS);
    expect(ok.ok && ok.data).toMatchObject({ marketingCapPerWeek: 2, quietHoursStart: 21, showPoweredBy: true });
    const tooMany = parseGuardrailsForm(getter({ ...base, marketingCapPerWeek: "4" }), DEFAULT_SETTINGS);
    expect(tooMany).toMatchObject({ ok: false, fields: { marketingCapPerWeek: expect.any(String) } });
    const { showPoweredBy: _unchecked, ...withoutBadge } = base;
    void _unchecked;
    const hidden = parseGuardrailsForm(getter(withoutBadge), DEFAULT_SETTINGS);
    expect(hidden.ok && hidden.data.showPoweredBy).toBe(false);
  });
});

describe("program form", () => {
  const base: ProgramFormValues = {
    name: "Coffee card",
    stampsRequired: "10",
    stampsPerVisit: "1",
    rewardTitle: "Free coffee",
    rewardDescription: "",
    rewardValue: "5.50",
    rewardCost: "1.20",
    welcomeStamps: "1",
    cooldownMinutes: "30",
    dailyMaxStamps: "4",
    rewardExpiryDays: "90",
    terms: "One stamp per visit.",
    referralsEnabled: "true",
    referralFriendStamps: "1",
    referralReferrerStamps: "1",
  };

  it("parses the rules and treats an empty expiry as never", () => {
    const result = parseProgramForm({ ...base, rewardExpiryDays: "" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({ stampsRequired: 10, rewardValueCents: 550, rewardCostCents: 120, rewardExpiryDays: null });
  });

  it("stops welcome stamps from filling the card and the daily cap from undercutting a visit", () => {
    expect(parseProgramForm({ ...base, stampsRequired: "3", welcomeStamps: "3" })).toMatchObject({
      ok: false,
      fields: { welcomeStamps: expect.any(String) },
    });
    expect(parseProgramForm({ ...base, stampsPerVisit: "3", dailyMaxStamps: "2" })).toMatchObject({
      ok: false,
      fields: { dailyMaxStamps: expect.any(String) },
    });
    expect(parseProgramForm({ ...base, stampsRequired: "ten" }).ok).toBe(false);
  });

  it("allows a daily cap of up to 1,000 stamps", () => {
    expect(parseProgramForm({ ...base, dailyMaxStamps: "1000" })).toMatchObject({ ok: true, data: { dailyMaxStamps: 1000 } });
    expect(parseProgramForm({ ...base, dailyMaxStamps: "1001" })).toMatchObject({
      ok: false,
      fields: { dailyMaxStamps: expect.any(String) },
    });
    expect(parseProgramForm({ ...base, dailyMaxStamps: "0" }).ok).toBe(false);
  });

  it("checks the friend-invite bonuses", () => {
    const parsed = parseProgramForm(base);
    expect(parsed).toMatchObject({
      ok: true,
      data: { referralsEnabled: true, referralFriendStamps: 1, referralReferrerStamps: 1 },
    });
    expect(parseProgramForm({ ...base, referralFriendStamps: "6" })).toMatchObject({
      ok: false,
      fields: { referralFriendStamps: expect.any(String) },
    });
    expect(parseProgramForm({ ...base, referralReferrerStamps: "-1" })).toMatchObject({
      ok: false,
      fields: { referralReferrerStamps: expect.any(String) },
    });
    // Invites that give nobody anything are a mistake, unless invites are off.
    expect(parseProgramForm({ ...base, referralFriendStamps: "0", referralReferrerStamps: "0" })).toMatchObject({
      ok: false,
      fields: { referralReferrerStamps: "Give at least one side a stamp, or turn invites off." },
    });
    expect(
      parseProgramForm({ ...base, referralsEnabled: "false", referralFriendStamps: "0", referralReferrerStamps: "0" }),
    ).toMatchObject({ ok: true, data: { referralsEnabled: false } });
  });

  it("describes invite changes and keeps promises already made", () => {
    const current = parseProgramForm(base);
    const off = parseProgramForm({ ...base, referralsEnabled: "false" });
    const bigger = parseProgramForm({ ...base, referralFriendStamps: "2" });
    if (!current.ok || !off.ok || !bigger.ok) throw new Error("fixtures should parse");
    expect(describeProgramChanges(current.data, off.data)).toEqual(["Friend invites turned off"]);
    expect(describeProgramChanges(current.data, bigger.data)).toEqual(["Bonus stamps for an invited friend: 1 → 2"]);
    expect(describeProgramImpact(current.data, off.data, { members: 3, wouldCompleteCard: 0 })[1]).toContain(
      "still earn their inviter a stamp",
    );
  });

  it("describes changes and their effect on members in plain language", () => {
    const current = parseProgramForm(base);
    const shorter = parseProgramForm({ ...base, stampsRequired: "8", rewardTitle: "Free latte" });
    const longer = parseProgramForm({ ...base, stampsRequired: "12" });
    if (!current.ok || !shorter.ok || !longer.ok) throw new Error("fixtures should parse");

    expect(describeProgramChanges(current.data, current.data)).toEqual([]);
    expect(describeProgramChanges(current.data, shorter.data)).toEqual([
      "Stamps for a reward: 10 → 8",
      "Reward: Free coffee → Free latte",
    ]);

    const impact = describeProgramImpact(current.data, shorter.data, { members: 240, wouldCompleteCard: 12 });
    expect(impact[0]).toBe("240 members keep every stamp and reward they already have.");
    expect(impact[1]).toContain("12 of them already have 8 or more stamps");
    expect(describeProgramImpact(current.data, longer.data, { members: 1, wouldCompleteCard: 0 })[1]).toContain(
      "2 more stamps than before",
    );
  });
});

describe("csv", () => {
  it("quotes only what needs quoting", () => {
    expect(csvCell("Maya R.")).toBe("Maya R.");
    expect(csvCell('Bought "two", then left')).toBe('"Bought ""two"", then left"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(-2)).toBe("-2");
  });

  it("defuses spreadsheet formulas in free text", () => {
    expect(csvCell("=HYPERLINK(\"http://evil.example\")")).toBe("\"'=HYPERLINK(\"\"http://evil.example\"\")\"");
    expect(csvCell("+1 stamp")).toBe("'+1 stamp");
    expect(csvCell("@maya")).toBe("'@maya");
  });

  it("ends rows with CRLF", () => {
    expect(csvRow(["a", 1, null, "b,c"])).toBe('a,1,,"b,c"\r\n');
  });
});
