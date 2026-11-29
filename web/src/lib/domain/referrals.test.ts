import { describe, expect, it } from "vitest";
import {
  REFERRAL_CAP,
  checkInvite,
  clampReferralStamps,
  decidePayout,
  joinStamps,
  normalizeReferralCode,
  referralsOffered,
} from "./referrals";

const DAY = 86_400_000;
const NOW = new Date("2026-11-18T20:00:00.000Z");

describe("normalizeReferralCode", () => {
  it("accepts readable and hex codes, in any case and with separators", () => {
    expect(normalizeReferralCode("k7qx2mpa")).toBe("K7QX2MPA");
    expect(normalizeReferralCode(" K7QX-2MPA ")).toBe("K7QX2MPA");
    expect(normalizeReferralCode("3F9C0A1B2D")).toBe("3F9C0A1B2D");
  });

  it("rejects anything that can't be a code", () => {
    expect(normalizeReferralCode(null)).toBeNull();
    expect(normalizeReferralCode(undefined)).toBeNull();
    expect(normalizeReferralCode("")).toBeNull();
    expect(normalizeReferralCode("ABC")).toBeNull();
    expect(normalizeReferralCode("A".repeat(17))).toBeNull();
    expect(normalizeReferralCode("K7QX2MP/")).toBeNull();
    expect(normalizeReferralCode("../../etc")).toBeNull();
  });
});

describe("clampReferralStamps", () => {
  it("keeps bonuses between 0 and 5 whole stamps", () => {
    expect(clampReferralStamps(1)).toBe(1);
    expect(clampReferralStamps(-2)).toBe(0);
    expect(clampReferralStamps(9)).toBe(5);
    expect(clampReferralStamps(2.7)).toBe(2);
    expect(clampReferralStamps(Number.NaN)).toBe(0);
  });
});

describe("joinStamps", () => {
  it("gives a referred friend the welcome stamp plus the bonus", () => {
    expect(joinStamps(1, 1, 10)).toEqual({ welcome: 1, bonus: 1, total: 2 });
    expect(joinStamps(0, 1, 10)).toEqual({ welcome: 0, bonus: 1, total: 1 });
    expect(joinStamps(1, 0, 10)).toEqual({ welcome: 1, bonus: 0, total: 1 });
  });

  it("never fills the card on joining", () => {
    expect(joinStamps(1, 1, 2)).toEqual({ welcome: 1, bonus: 0, total: 1 });
    expect(joinStamps(1, 5, 4)).toEqual({ welcome: 1, bonus: 2, total: 3 });
    expect(joinStamps(3, 3, 3)).toEqual({ welcome: 2, bonus: 0, total: 2 });
  });

  it("ignores a bonus outside the allowed range", () => {
    expect(joinStamps(1, 50, 20)).toEqual({ welcome: 1, bonus: 5, total: 6 });
    expect(joinStamps(1, -3, 10)).toEqual({ welcome: 1, bonus: 0, total: 1 });
  });
});

describe("referralsOffered", () => {
  const card = { welcomeStamps: 1, stampsRequired: 10 };
  it("needs the switch on and something to give", () => {
    expect(referralsOffered({ ...card, referralsEnabled: true, referralFriendStamps: 1, referralReferrerStamps: 1 })).toBe(true);
    expect(referralsOffered({ ...card, referralsEnabled: true, referralFriendStamps: 0, referralReferrerStamps: 1 })).toBe(true);
    expect(referralsOffered({ ...card, referralsEnabled: false, referralFriendStamps: 1, referralReferrerStamps: 1 })).toBe(false);
    expect(referralsOffered({ ...card, referralsEnabled: true, referralFriendStamps: 0, referralReferrerStamps: 0 })).toBe(false);
  });

  it("isn't offered when the friend's bonus can't fit and the inviter gets nothing", () => {
    const short = { welcomeStamps: 1, stampsRequired: 2, referralsEnabled: true };
    expect(referralsOffered({ ...short, referralFriendStamps: 3, referralReferrerStamps: 0 })).toBe(false);
    expect(referralsOffered({ ...short, referralFriendStamps: 3, referralReferrerStamps: 1 })).toBe(true);
  });
});

describe("checkInvite", () => {
  const program = {
    referralsEnabled: true,
    referralFriendStamps: 1,
    referralReferrerStamps: 1,
    welcomeStamps: 1,
    stampsRequired: 10,
  };
  const inviter = { consumerId: "con_maya", businessId: "biz_a", removed: false, blocked: false };
  const base = { program, businessId: "biz_a", joiningConsumerId: "con_sam", inviter };

  it("accepts a new friend at the same business", () => {
    expect(checkInvite(base)).toEqual({ ok: true });
  });

  it("refuses self-invites, other businesses, inactive inviters and switched-off programs", () => {
    expect(checkInvite({ ...base, joiningConsumerId: "con_maya" })).toEqual({ ok: false, reason: "self" });
    expect(checkInvite({ ...base, businessId: "biz_b" })).toEqual({ ok: false, reason: "other_business" });
    expect(checkInvite({ ...base, inviter: { ...inviter, removed: true } })).toEqual({
      ok: false,
      reason: "inviter_inactive",
    });
    expect(checkInvite({ ...base, inviter: { ...inviter, blocked: true } })).toEqual({
      ok: false,
      reason: "inviter_inactive",
    });
    expect(checkInvite({ ...base, program: { ...program, referralsEnabled: false } })).toEqual({
      ok: false,
      reason: "disabled",
    });
  });
});

describe("decidePayout", () => {
  const base = {
    now: NOW,
    expiresAt: new Date(NOW.getTime() + DAY),
    inviterRemoved: false,
    inviterBlocked: false,
    rewardedRecently: 0,
  };

  it("pays the inviter on the friend's first visit", () => {
    expect(decidePayout(base)).toBe("reward");
    expect(decidePayout({ ...base, rewardedRecently: REFERRAL_CAP - 1 })).toBe("reward");
  });

  it("stops paying past the cap", () => {
    expect(decidePayout({ ...base, rewardedRecently: REFERRAL_CAP })).toBe("capped");
  });

  it("expires late visits and inviters who can no longer earn", () => {
    expect(decidePayout({ ...base, expiresAt: new Date(NOW.getTime() - 1) })).toBe("expired");
    expect(decidePayout({ ...base, expiresAt: NOW })).toBe("reward");
    expect(decidePayout({ ...base, inviterRemoved: true })).toBe("expired");
    expect(decidePayout({ ...base, inviterBlocked: true })).toBe("expired");
  });
});
