import { describeLogEvent } from "./event-text";
import { describe, expect, it } from "vitest";
import { CATEGORY_INFO, contrastRatio, designWarnings, defaultDesign, publishBlocker } from "./defaults";
import type { CardDesign } from "@/lib/db/json-types";
import { bucketOf, decideSend, isHoldout, pickVariant } from "./guardrails";
import type { SendInput } from "./guardrails";
import { classify } from "./lifecycle";
import { fromFriendlyTags, renderTemplate, stampMessage, toFriendlyTags } from "./message-text";
import { publishReachText } from "./publish-reach";
import { applyAdjustment, computeStamps, cooldownRemainingSeconds, nextAverageGap } from "./stamps";
import { aesCmac, computeSdmMac, decryptPiccData, verifySun } from "./sun";

const DAY = 86_400_000;

describe("computeStamps", () => {
  const base = {
    currentStamps: 7,
    stampsRequired: 10,
    stampsPerVisit: 1,
    quantity: 1,
    offer: null,
    baseStampsToday: 0,
    dailyMaxStamps: 4,
  };

  it("adds one stamp per visit", () => {
    expect(computeStamps(base)).toMatchObject({ ok: true, earned: 1, newStamps: 8, rewardsEarned: 0 });
  });

  it("carries extra stamps over when a card fills up", () => {
    const result = computeStamps({ ...base, currentStamps: 9, quantity: 3 });
    expect(result).toMatchObject({ ok: true, earned: 3, newStamps: 2, rewardsEarned: 1 });
  });

  it("doubles base stamps and adds bonus stamps on top of the daily cap", () => {
    const doubled = computeStamps({ ...base, quantity: 4, offer: { kind: "double_stamps", value: 0, title: "2x" } });
    expect(doubled).toMatchObject({ ok: true, baseStamps: 4, bonusStamps: 4, earned: 8, newStamps: 5, rewardsEarned: 1 });
    const bonus = computeStamps({ ...base, offer: { kind: "bonus_stamps", value: 2, title: "+2" } });
    expect(bonus).toMatchObject({ ok: true, baseStamps: 1, bonusStamps: 2, earned: 3 });
  });

  it("ignores offers that are perks rather than stamps", () => {
    const result = computeStamps({ ...base, offer: { kind: "free_item", value: 0, title: "Free cookie" } });
    expect(result).toMatchObject({ ok: true, earned: 1, bonusStamps: 0 });
  });

  it("trims to the daily maximum and then refuses", () => {
    expect(computeStamps({ ...base, quantity: 3, baseStampsToday: 2 })).toMatchObject({
      ok: true,
      baseStamps: 2,
      limitedByDailyMax: true,
    });
    expect(computeStamps({ ...base, baseStampsToday: 4 })).toEqual({ ok: false, reason: "daily_limit" });
  });
});

describe("adjustments and cooldown", () => {
  it("never drops below zero and can complete a card", () => {
    expect(applyAdjustment(2, -5, 10)).toEqual({ newStamps: 0, rewardsEarned: 0, appliedDelta: -2 });
    expect(applyAdjustment(8, 3, 10)).toEqual({ newStamps: 1, rewardsEarned: 1, appliedDelta: 3 });
  });

  it("counts down the cooldown", () => {
    const last = new Date("2026-11-18T20:00:00Z");
    expect(cooldownRemainingSeconds(last, 30, new Date("2026-11-18T20:10:00Z"))).toBe(1200);
    expect(cooldownRemainingSeconds(last, 30, new Date("2026-11-18T20:30:00Z"))).toBe(0);
    expect(cooldownRemainingSeconds(null, 30, last)).toBe(0);
  });

  it("keeps a running average of visit gaps", () => {
    let average: number | null = null;
    average = nextAverageGap(average, 1, 4);
    average = nextAverageGap(average, 2, 2);
    average = nextAverageGap(average, 3, 6);
    expect(average).toBeCloseTo(4, 10);
  });
});

describe("classify", () => {
  const now = new Date("2026-11-28T20:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const stats = {
    joinedAt: ago(60),
    lastVisitAt: ago(2),
    visits30d: 6,
    avgGapDays: 4,
    stamps: 5,
    stampsRequired: 10,
    rewardsAvailable: 0,
    isVip: false,
    removedAt: null,
  };

  it("marks an active regular", () => {
    expect(classify(stats, now)).toMatchObject({ primary: "regular", segments: ["regular"] });
  });

  it("uses twice the usual gap, with a 14-day floor, for at risk", () => {
    expect(classify({ ...stats, lastVisitAt: ago(13), visits30d: 1 }, now).primary).toBe("active");
    expect(classify({ ...stats, lastVisitAt: ago(15), visits30d: 1 }, now).primary).toBe("at_risk");
    // A weekly-ish customer (10-day gap) isn't at risk until day 20.
    expect(classify({ ...stats, avgGapDays: 10, lastVisitAt: ago(18), visits30d: 1 }, now).primary).toBe("active");
    expect(classify({ ...stats, avgGapDays: 10, lastVisitAt: ago(21), visits30d: 1 }, now).primary).toBe("at_risk");
  });

  it("turns lapsed at 30 days and never both lapsed and at risk", () => {
    const result = classify({ ...stats, lastVisitAt: ago(31), visits30d: 0 }, now);
    expect(result.primary).toBe("lapsed");
    expect(result.segments).not.toContain("at_risk");
  });

  it("flags close to reward, reward waiting, new and removed", () => {
    const result = classify(
      { ...stats, joinedAt: ago(3), stamps: 9, rewardsAvailable: 1, removedAt: ago(1), visits30d: 1 },
      now,
    );
    expect(result.segments).toEqual(["new", "close_to_reward", "reward_waiting", "removed"]);
  });

  it("measures inactivity from the join date for members who never visited", () => {
    const result = classify({ ...stats, joinedAt: ago(40), lastVisitAt: null, visits30d: 0 }, now);
    expect(result.primary).toBe("lapsed");
    expect(result.daysSinceLastVisit).toBeNull();
  });
});

describe("guardrails", () => {
  const input: SendInput = {
    kind: "marketing",
    marketingOptIn: true,
    removed: false,
    blocked: false,
    marketingSentLast7Days: 0,
    capPerWeek: 2,
    now: new Date("2026-11-18T20:00:00Z"), // noon in Vancouver
    timeZone: "America/Vancouver",
    quietHoursStart: 21,
    quietHoursEnd: 9,
    respectQuietHours: true,
  };

  it("sends during the day", () => {
    expect(decideSend(input)).toEqual({ action: "send" });
  });

  it("enforces the weekly cap and consent for marketing only", () => {
    expect(decideSend({ ...input, marketingSentLast7Days: 2 })).toEqual({ action: "skip", reason: "frequency_cap" });
    expect(decideSend({ ...input, marketingOptIn: false })).toEqual({ action: "skip", reason: "opted_out" });
    expect(decideSend({ ...input, kind: "transactional", marketingOptIn: false, marketingSentLast7Days: 9 })).toEqual({
      action: "send",
    });
  });

  it("defers to the end of quiet hours, including across midnight", () => {
    // 11pm in Vancouver on Nov 18 is 07:00 UTC on Nov 19; quiet hours end at 9am local (17:00 UTC).
    const late = decideSend({ ...input, now: new Date("2026-11-19T07:00:00Z") });
    expect(late).toEqual({ action: "defer", until: new Date("2026-11-19T17:00:00Z") });
    // 6am local is still quiet, and ends the same morning.
    const early = decideSend({ ...input, now: new Date("2026-11-19T14:00:00Z") });
    expect(early).toEqual({ action: "defer", until: new Date("2026-11-19T17:00:00Z") });
  });

  it("lets a reply to the customer's own action through at night", () => {
    const result = decideSend({
      ...input,
      kind: "transactional",
      respectQuietHours: false,
      now: new Date("2026-11-19T07:00:00Z"),
    });
    expect(result).toEqual({ action: "send" });
  });

  it("assigns holdout and variants consistently and roughly in proportion", () => {
    const ids = Array.from({ length: 4000 }, (_, i) => `crd_${i}`);
    const held = ids.filter((id) => isHoldout(id, "cmp_x", 10)).length;
    expect(held).toBeGreaterThan(320);
    expect(held).toBeLessThan(480);
    expect(isHoldout("crd_1", "cmp_x", 0)).toBe(false);
    expect(bucketOf("a", "b")).toBe(bucketOf("a", "b"));

    const variants = [
      { id: "a", body: "A", weight: 1 },
      { id: "b", body: "B", weight: 3 },
    ];
    const chosen = ids.map((id) => pickVariant(id, "cmp_x", variants).id);
    const shareB = chosen.filter((id) => id === "b").length / ids.length;
    expect(shareB).toBeGreaterThan(0.7);
    expect(shareB).toBeLessThan(0.8);
    expect(pickVariant("crd_7", "cmp_x", variants).id).toBe(pickVariant("crd_7", "cmp_x", variants).id);
  });
});

describe("message text", () => {
  it("matches the PRD wording", () => {
    expect(stampMessage(7, 10, "Free coffee")).toBe("7/10. 3 more for a free coffee.");
    expect(stampMessage(9, 10, "Free coffee")).toBe("9/10. Just 1 more for your free coffee.");
  });

  it("fills placeholders and leaves unknown ones visible", () => {
    const vars = { business: "Test Café", firstName: null, stamps: 9, required: 10, reward: "free coffee" };
    expect(renderTemplate("Hi {first_name}! {remaining} more for a {reward} at {business}. {oops}", vars)).toBe(
      "Hi there! 1 more for a free coffee at Test Café. {oops}",
    );
  });

  it("shows owners readable tags instead of braces, and stores braces", () => {
    const stored = "Hi {first_name}! {remaining} more for a {reward}. {oops}";
    const friendly = toFriendlyTags(stored);
    expect(friendly).toBe("Hi [First name]! [Stamps left] more for a [Reward]. {oops}");
    expect(fromFriendlyTags(friendly)).toBe(stored);
    // Typed by hand, in any case, with stray spaces; unrelated brackets are left alone.
    expect(fromFriendlyTags("Hey [first  NAME], see [the menu] at [Business name]")).toBe(
      "Hey {first_name}, see [the menu] at {business}",
    );
  });
});

describe("design checks", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("warns about unreadable text but accepts the defaults", () => {
    const design = defaultDesign("The Library Café", "coffee");
    expect(designWarnings(design)).toEqual([]);
    expect(design.logoText).toBe("LC");
    const bad = designWarnings({ ...design, foregroundColor: "#22402F" });
    expect(bad.map((warning) => warning.field)).toContain("foregroundColor");
  });
});

describe("NTAG 424 secure tags", () => {
  const hex = (text: string) => Buffer.from(text, "hex");

  it("implements AES-CMAC per RFC 4493", () => {
    const key = hex("2b7e151628aed2a6abf7158809cf4f3c");
    expect(aesCmac(key, Buffer.alloc(0)).toString("hex")).toBe("bb1d6929e95937287fa37d129b756746");
    expect(aesCmac(key, hex("6bc1bee22e409f96e93d7e117393172a")).toString("hex")).toBe(
      "070a16b46b4d4144f79bdd9dd04a287c",
    );
    expect(
      aesCmac(key, hex("6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411")).toString(
        "hex",
      ),
    ).toBe("dfa66747de9ae63030ca32611497c827");
  });

  // Worked example from NXP application note AN12196 (all-zero keys).
  const zeroKey = "00000000000000000000000000000000";
  const encrypted = "EF963FF7828658A599F3041510671E88";
  const mac = "94EED9EE65337086";

  it("decrypts the PICC data from the AN12196 example", () => {
    expect(decryptPiccData(zeroKey, encrypted)).toEqual({ uid: "04DE5F1EACC040", counter: 61 });
  });

  it("reproduces the AN12196 MAC and rejects a tampered one", () => {
    expect(computeSdmMac(zeroKey, "04DE5F1EACC040", 61)).toBe(mac);
    expect(verifySun({ metaKeyHex: zeroKey, fileKeyHex: zeroKey }, encrypted, mac)).toEqual({
      ok: true,
      uid: "04DE5F1EACC040",
      counter: 61,
    });
    expect(verifySun({ metaKeyHex: zeroKey, fileKeyHex: zeroKey }, encrypted, "94EED9EE65337087")).toEqual({
      ok: false,
      reason: "bad_mac",
    });
    expect(verifySun({ metaKeyHex: zeroKey, fileKeyHex: zeroKey }, "nothex", mac)).toEqual({
      ok: false,
      reason: "malformed",
    });
  });
});

describe("activity log text", () => {
  const stamp = { type: "stamp" as const, stampsDelta: 1, amountCents: 700, source: "staff", reason: null, meta: null, tapKeyId: null };

  it("leaves out what the other columns show", () => {
    expect(describeLogEvent(stamp)).toMatchObject({ title: "Stamp", detail: null });
    expect(describeLogEvent({ ...stamp, meta: { offerTitle: "Double day", bonusStamps: 1 } }).detail).toBe("Double day");
    expect(describeLogEvent({ ...stamp, type: "adjust", reason: "Forgot" }).detail).toBe("Forgot");
    expect(describeLogEvent({ ...stamp, type: "join", source: "qr", tapKeyId: "tk_1" }).detail).toBe("QR poster");
  });
});

describe("publishReachText", () => {
  const web = "Web and app cards show the new design right away.";

  it("counts the cards in each wallet", () => {
    expect(publishReachText({ appleWallet: 412, googleWallet: 30 })).toBe(
      `Updates 412 cards in Apple Wallet and up to 30 in Google Wallet quietly, with no notification. ${web}`,
    );
    expect(publishReachText({ appleWallet: 1, googleWallet: 0 })).toBe(
      `Updates 1 card in Apple Wallet quietly, with no notification. ${web}`,
    );
    expect(publishReachText({ appleWallet: 0, googleWallet: 2 })).toBe(
      `Updates up to 2 cards in Google Wallet quietly, with no notification. ${web}`,
    );
  });

  it("leaves Google out when it isn't set up, and says when no wallet has the card", () => {
    expect(publishReachText({ appleWallet: 3, googleWallet: null })).toBe(
      `Updates 3 cards in Apple Wallet quietly, with no notification. ${web}`,
    );
    expect(publishReachText({ appleWallet: 0, googleWallet: null })).toBe(`No cards are in a wallet yet. ${web}`);
  });
});

describe("publishBlocker", () => {
  const design = { ...CATEGORY_INFO.coffee.palette, programName: "Card", rewardLine: "Reward", logoText: "LC" } as CardDesign;

  it("lets every starter palette publish", () => {
    for (const info of Object.values(CATEGORY_INFO)) expect(publishBlocker({ ...design, ...info.palette })).toBeNull();
  });

  it("blocks an invalid color and unreadable text or labels", () => {
    expect(publishBlocker({ ...design, accentColor: "ZZZ" })).toMatch(/invalid color/);
    expect(publishBlocker({ ...design, foregroundColor: design.backgroundColor })).toMatch(/contrast/);
    expect(publishBlocker({ ...design, labelColor: design.backgroundColor })).toMatch(/contrast/);
  });
});
