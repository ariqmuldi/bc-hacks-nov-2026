import { describe, expect, it } from "vitest";
import { DEFAULT_HOURS, defaultRewardLine, rewardLineAfterProgramChange } from "./defaults";
import { PASS_PROFILE_FIELDS, passProfileChanged, passSettingsChanged } from "./pass-profile";
import type { PassProfile } from "./pass-profile";

const profile: PassProfile = {
  name: "Test Café",
  hours: DEFAULT_HOURS,
  address: "1 Test Street",
  city: "Vancouver, BC",
  phone: "+1 604 555 0100",
  latitude: 49.26,
  longitude: -123.25,
};

describe("pass profile changes", () => {
  it("is unchanged for the same values, even with hours rebuilt in another key order", () => {
    const reordered = DEFAULT_HOURS.map((day) => ({ closes: day.closes, opens: day.opens }));
    expect(passProfileChanged(profile, { ...profile, hours: reordered })).toBe(false);
  });

  it("notices a change to any field printed on the pass", () => {
    const changed: { [K in keyof PassProfile]: PassProfile[K] } = {
      name: "Renamed Café",
      hours: DEFAULT_HOURS.map((day, index) => (index === 1 ? { opens: null, closes: null } : day)),
      address: "2 Other Street",
      city: "Burnaby, BC",
      phone: "+1 604 555 0199",
      latitude: 49.3,
      longitude: -123.1,
    };
    for (const field of PASS_PROFILE_FIELDS) {
      expect(passProfileChanged(profile, { ...profile, [field]: changed[field] }), field).toBe(true);
    }
    expect(passProfileChanged(profile, { ...profile, phone: null })).toBe(true);
  });

  it("ignores profile fields that aren't on the pass", () => {
    const before: PassProfile & { tagline: string; website: string | null } = { ...profile, tagline: "Old", website: null };
    const after: typeof before = { ...before, tagline: "New", website: "https://cafe.test" };
    expect(passProfileChanged(before, after)).toBe(false);
  });

  it("only refreshes for settings when the Powered by Loop line changes", () => {
    expect(passSettingsChanged({ showPoweredBy: true }, { showPoweredBy: false })).toBe(true);
    expect(passSettingsChanged({ showPoweredBy: true }, { showPoweredBy: true })).toBe(false);
    // Older rows may not have the key yet.
    expect(passSettingsChanged({}, { showPoweredBy: false })).toBe(false);
  });
});

describe("reward line after a program change", () => {
  const saved = { stampsRequired: 10, rewardTitle: "Free coffee" };
  const generated = defaultRewardLine(10, "Free coffee");

  it("follows the rules while it is still the generated line", () => {
    expect(rewardLineAfterProgramChange(generated, saved, { ...saved, stampsRequired: 12 })).toEqual({
      kind: "follows",
      suggested: "Collect 12 stamps, get a free coffee",
    });
  });

  it("flags a custom line when stamps needed change", () => {
    expect(
      rewardLineAfterProgramChange("Buy 9, get your 10th coffee free", saved, { ...saved, stampsRequired: 8 }),
    ).toEqual({ kind: "stale", suggested: "Collect 8 stamps, get a free coffee" });
  });

  it("flags a custom line when the reward changes", () => {
    expect(
      rewardLineAfterProgramChange("Buy 9, get your 10th coffee free", saved, { ...saved, rewardTitle: "Free latte" }),
    ).toEqual({ kind: "stale", suggested: "Collect 10 stamps, get a free latte" });
  });

  it("leaves the line alone when the reward rules don't change", () => {
    expect(rewardLineAfterProgramChange("Buy 9, get your 10th coffee free", saved, saved)).toEqual({
      kind: "unchanged",
    });
    expect(rewardLineAfterProgramChange(generated, saved, saved)).toEqual({ kind: "unchanged" });
  });

  it("doesn't warn when a custom line already reads like the new default", () => {
    expect(
      rewardLineAfterProgramChange("Collect 8 stamps, get a free coffee", saved, { ...saved, stampsRequired: 8 }),
    ).toEqual({ kind: "unchanged" });
  });
});
