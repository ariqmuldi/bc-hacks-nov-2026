import { describe, expect, it } from "vitest";
import {
  appTapLink,
  compareForWallet,
  customerHistoryText,
  daysInMonth,
  errorCopy,
  formatElapsed,
  isValidBirthday,
  newestStampIndex,
  pickSecondaryPrompt,
  progressLine,
  redemptionCode,
  stampHeadline,
  waitLabel,
  walletChoices,
  walletUrl,
} from "./tap-copy";
import type { TapErrorReason } from "./types";

describe("stamp wording", () => {
  it("counts stamps and what is left", () => {
    expect(stampHeadline(1)).toBe("+1 stamp");
    expect(stampHeadline(2)).toBe("+2 stamps");
    expect(progressLine(7, 10, "Free coffee", 0)).toBe("3 more for a free coffee");
    expect(progressLine(9, 10, "Free coffee", 0)).toBe("Just 1 more for your free coffee");
  });

  it("says the reward is ready on a card that just reset", () => {
    expect(progressLine(0, 10, "Free coffee", 1)).toBe("Your free coffee is ready");
    // With a reward banked and new stamps on the card, progress toward the next one matters more.
    expect(progressLine(3, 10, "Free coffee", 1)).toBe("7 more for a free coffee");
  });

  it("highlights the newest stamp, or nothing after a reset", () => {
    expect(newestStampIndex(7)).toBe(6);
    expect(newestStampIndex(0)).toBeNull();
  });
});

describe("birthdays", () => {
  it("knows month lengths, allowing February 29", () => {
    expect(daysInMonth(2)).toBe(29);
    expect(daysInMonth(4)).toBe(30);
    expect(daysInMonth(12)).toBe(31);
  });

  it("needs both parts or neither, and a real date", () => {
    expect(isValidBirthday(null, null)).toBe(true);
    expect(isValidBirthday(3, null)).toBe(false);
    expect(isValidBirthday(null, 12)).toBe(false);
    expect(isValidBirthday(2, 30)).toBe(false);
    expect(isValidBirthday(13, 1)).toBe(false);
    expect(isValidBirthday(2, 29)).toBe(true);
  });
});

describe("redemption screen", () => {
  it("derives a short code from the event id", () => {
    expect(redemptionCode("evt_0123456789abcdefg7k2m")).toBe("R-7K2M");
    expect(redemptionCode("x")).toBe("R-000X");
  });

  it("counts up in seconds, then minutes", () => {
    expect(formatElapsed(0)).toBe("just now");
    expect(formatElapsed(12_400)).toBe("12 seconds ago");
    expect(formatElapsed(60_000)).toBe("1 minute ago");
    expect(formatElapsed(185_000)).toBe("3 minutes ago");
  });
});

describe("error wording", () => {
  const reasons: TapErrorReason[] = [
    "cooldown",
    "daily_limit",
    "inactive_key",
    "expired_code",
    "used_code",
    "needs_tap",
    "invalid_link",
    "blocked",
    "not_live",
    "rate_limited",
    "session_expired",
    "unavailable",
  ];

  it("has a title and a next step for every reason", () => {
    for (const reason of reasons) {
      const copy = errorCopy(reason, { businessName: "Test Café", retryAfterSeconds: 90 });
      expect(copy.title.length, reason).toBeGreaterThan(5);
      expect(copy.body.length, reason).toBeGreaterThan(10);
    }
  });

  it("tells the customer how long the cooldown lasts", () => {
    expect(errorCopy("cooldown", { businessName: "Test Café", retryAfterSeconds: 25 * 60 }).body).toContain("25 minutes");
    expect(waitLabel(59)).toBe("less than a minute");
    expect(waitLabel(61)).toBe("2 minutes");
    expect(waitLabel(60)).toBe("1 minute");
  });

  it("names the business where the customer has to ask someone", () => {
    expect(errorCopy("blocked", { businessName: "Test Café", retryAfterSeconds: null }).body).toContain("Test Café");
  });
});

describe("wallet buttons and the follow-up prompt", () => {
  const card = { inAppleWallet: false, inGoogleWallet: false, hasBackup: false };

  it("offers only wallets this server can issue, for this phone", () => {
    expect(walletChoices("ios", { apple: true, google: true })).toEqual(["apple"]);
    expect(walletChoices("android", { apple: true, google: true })).toEqual(["google"]);
    expect(walletChoices("desktop", { apple: true, google: true })).toEqual(["apple", "google"]);
    expect(walletChoices("ios", { apple: false, google: true })).toEqual([]);
    expect(walletChoices("android", { apple: false, google: false })).toEqual([]);
  });

  it("builds the pass links from the card's access token", () => {
    expect(walletUrl("apple", "tok")).toBe("/api/passes/tok");
    expect(walletUrl("google", "tok")).toBe("/api/google-wallet/save/tok");
  });

  it("prefers the wallet, then a backup, then the app", () => {
    expect(pickSecondaryPrompt(card, "ios", { apple: true, google: false })).toBe("apple_wallet");
    expect(pickSecondaryPrompt(card, "android", { apple: true, google: true })).toBe("google_wallet");
    expect(pickSecondaryPrompt({ ...card, inAppleWallet: true }, "ios", { apple: true, google: false })).toBe("backup");
    expect(pickSecondaryPrompt(card, "ios", { apple: false, google: false })).toBe("backup");
    expect(pickSecondaryPrompt({ ...card, hasBackup: true }, "ios", { apple: false, google: false })).toBe("app");
  });

  it("never promises a wallet the phone can't use", () => {
    expect(pickSecondaryPrompt(card, "ios", { apple: false, google: true })).toBe("backup");
  });
});

describe("my cards order", () => {
  const make = (stamps: number, rewards: number) => ({
    stamps,
    stampsRequired: 10,
    rewards: Array.from({ length: rewards }, (_, index) => ({ id: String(index), title: "r", earnedAt: 0, expiresAt: null })),
  });

  it("puts a waiting reward first, then the card closest to one", () => {
    const sorted = [make(2, 0), make(9, 0), make(0, 1), make(5, 0)].sort(compareForWallet);
    expect(sorted.map((card) => `${card.stamps}/${card.rewards.length}`)).toEqual(["0/1", "9/0", "5/0", "2/0"]);
  });
});

describe("app hand-off", () => {
  it("only offers the app for links that aren't one-time", () => {
    expect(appTapLink("https://loop.example/t/k_abc", false)).toBe(
      "loop://tap?url=https%3A%2F%2Floop.example%2Ft%2Fk_abc",
    );
    expect(appTapLink("https://loop.example/t/k_abc", true)).toBeNull();
  });
});

describe("history as the customer reads it", () => {
  const base = { stampsDelta: 0, title: "", detail: null, rewardTitle: null };

  it("keeps neutral wording and rewrites business-facing lines", () => {
    expect(customerHistoryText({ ...base, type: "stamp", stampsDelta: 1, title: "+1 stamp", detail: "$6.75" })).toEqual({
      title: "+1 stamp",
      detail: "$6.75",
    });
    expect(customerHistoryText({ ...base, type: "card_removed", title: "Removed their card" }).title).toBe(
      "You left the program",
    );
    expect(customerHistoryText({ ...base, type: "redeem", rewardTitle: "Free coffee" }).title).toBe(
      "You used a free coffee",
    );
  });

  it("never shows staff's internal reason for a manual change", () => {
    const text = customerHistoryText({
      ...base,
      type: "adjust",
      stampsDelta: -1,
      title: "Removed 1 stamp by hand",
      detail: "Stamped twice by mistake",
    });
    expect(text).toEqual({ title: "The team removed 1 stamp", detail: null });
  });
});
