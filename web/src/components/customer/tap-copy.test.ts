import { describe, expect, it } from "vitest";
import {
  UNASKED_JOIN,
  appTapLink,
  compareForWallet,
  customerHistoryText,
  daysInMonth,
  errorCopy,
  formatElapsed,
  isValidBirthday,
  joinRescue,
  joinsWithoutAsking,
  newestStampIndex,
  passHandoffUrl,
  pickSecondaryPrompt,
  progressLine,
  redemptionCode,
  stampHeadline,
  waitLabel,
  walletChoices,
  walletUrl,
  inviteDetail,
  inviteHeadline,
  inviteOfferLine,
  inviteProgressLine,
  inviteShareText,
} from "./tap-copy";
import type { CardView, TapErrorReason, TapState } from "./types";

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

const REASONS: TapErrorReason[] = [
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

describe("error wording", () => {

  it("has a title and a next step for every reason", () => {
    for (const reason of REASONS) {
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

describe("handing over the pass after the join form", () => {
  const apple = { apple: true, google: false };
  const view = (over: Partial<CardView> = {}): CardView => ({
    id: "crd_1",
    accessToken: "tok",
    scanCode: "LOOP-1",
    stamps: 1,
    stampsRequired: 10,
    rewardTitle: "Free coffee",
    rewards: [],
    message: null,
    offer: null,
    marketingOptIn: true,
    displayName: null,
    hasBackup: false,
    inAppleWallet: false,
    inGoogleWallet: false,
    removed: false,
    version: 1,
    ...over,
  });
  const stamped = (card: CardView): TapState => ({
    status: "stamped",
    card,
    earned: 1,
    bonusStamps: 0,
    rewardsEarned: 0,
    offerTitle: null,
    perk: null,
    limitedByDailyMax: false,
  });
  const refused = (reason: TapErrorReason, card: CardView | null): TapState => ({
    status: "error",
    reason,
    retryAfterSeconds: null,
    card,
  });

  it("opens the pass for a new member on a phone with a wallet", () => {
    expect(passHandoffUrl({ status: "joined", card: view() }, "ios", apple)).toBe("/api/passes/tok");
    expect(passHandoffUrl({ status: "joined", card: view() }, "android", { apple: true, google: true })).toBe(
      "/api/google-wallet/save/tok",
    );
  });

  it("also opens it for someone who came back and got a stamp instead of a new card", () => {
    expect(passHandoffUrl({ status: "joined", card: view(), returning: true }, "ios", apple)).toBe("/api/passes/tok");
    expect(passHandoffUrl(stamped(view()), "ios", apple)).toBe("/api/passes/tok");
  });

  it("doesn't rely on what we believe is installed, because the button promised the pass", () => {
    // The installed flag can be stale (a deletion we never heard about). Wallet shows
    // a pass it already holds rather than adding a second one.
    expect(passHandoffUrl({ status: "joined", card: view({ inAppleWallet: true }) }, "ios", apple)).toBe("/api/passes/tok");
  });

  it("stays put when there is no pass to give, or the press was refused", () => {
    expect(passHandoffUrl({ status: "joined", card: view() }, "ios", { apple: false, google: true })).toBeNull();
    expect(passHandoffUrl(refused("session_expired", null), "ios", apple)).toBeNull();
    expect(passHandoffUrl(refused("blocked", view()), "ios", apple)).toBeNull();
    expect(passHandoffUrl({ status: "join", sessionId: "ts_1", invite: null }, "ios", apple)).toBeNull();
    expect(passHandoffUrl({ status: "choose", sessionId: "ts_1", card: view() }, "ios", apple)).toBeNull();
  });

  it("leaves the choice of wallet to people on a computer", () => {
    expect(passHandoffUrl({ status: "joined", card: view() }, "desktop", { apple: true, google: true })).toBeNull();
  });
});

describe("joining straight from the scan", () => {
  it("skips the join screen only on a phone that can be handed its pass", () => {
    expect(joinsWithoutAsking("ios", { apple: true, google: false })).toBe(true);
    expect(joinsWithoutAsking("android", { apple: false, google: true })).toBe(true);
    // No pass to give: the join screen is where the customer gets their web card.
    expect(joinsWithoutAsking("ios", { apple: false, google: true })).toBe(false);
    expect(joinsWithoutAsking("android", { apple: true, google: false })).toBe(false);
    // On a computer there is no wallet to open, so the screen explains the program first.
    expect(joinsWithoutAsking("desktop", { apple: true, google: true })).toBe(false);
  });

  it("joins with nothing the customer didn't choose: no name, no birthday, no offers", () => {
    expect(UNASKED_JOIN).toEqual({ firstName: "", birthdayMonth: null, birthdayDay: null, marketingOptIn: false });
  });

  it("opens the pass after a plain stamp too, so a member sees the new total in their wallet", () => {
    const card = {
      id: "crd_1",
      accessToken: "tok",
      scanCode: "LOOP-1",
      stamps: 2,
      stampsRequired: 10,
      rewardTitle: "Free coffee",
      rewards: [],
      message: null,
      offer: null,
      marketingOptIn: false,
      displayName: null,
      hasBackup: false,
      inAppleWallet: true,
      inGoogleWallet: false,
      removed: false,
      version: 1,
    };
    const stamped: TapState = {
      status: "stamped",
      card,
      earned: 1,
      bonusStamps: 0,
      rewardsEarned: 0,
      offerTitle: null,
      perk: null,
      limitedByDailyMax: false,
    };
    expect(passHandoffUrl(stamped, "ios", { apple: true, google: false })).toBe("/api/passes/tok");
    // Mid-decision and confirmation screens are for the counter, not for a wallet sheet.
    expect(passHandoffUrl({ status: "choose", sessionId: "ts_1", card }, "ios", { apple: true, google: false })).toBeNull();
    expect(
      passHandoffUrl({ status: "redeemed", card, rewardTitle: "Free coffee", redeemedAgoMs: 0, code: "AB12" }, "ios", {
        apple: true,
        google: false,
      }),
    ).toBeNull();
  });
});

describe("recovering from a dead link", () => {
  it("offers the poster sign-up only where rescanning is the sole alternative", () => {
    const rescued: TapErrorReason[] = ["session_expired", "used_code", "expired_code"];
    for (const reason of REASONS) expect(joinRescue(reason), reason).toBe(rescued.includes(reason));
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

describe("invite wording", () => {
  it("names the inviter only when they shared a name", () => {
    expect(inviteHeadline("Maya")).toBe("Maya invited you");
    expect(inviteHeadline(null)).toBe("A friend invited you");
  });

  it("says what the invite changes for the person joining", () => {
    expect(inviteDetail(2, 1, 1)).toBe("Your card starts with 2 stamps instead of 1, thanks to their invite.");
    expect(inviteDetail(1, 1, 0)).toBe("Your card starts with 1 stamp, thanks to their invite.");
    expect(inviteDetail(1, 0, 1)).toBe("Join with their invite.");
  });

  it("never promises the inviter a stamp before the friend visits", () => {
    expect(inviteOfferLine(1, 1)).toBe("They start with an extra stamp, and you get 1 stamp when they first visit.");
    expect(inviteOfferLine(2, 3)).toBe("They start with 2 extra stamps, and you get 3 stamps when they first visit.");
    expect(inviteOfferLine(1, 0)).toBe("They start with an extra stamp.");
    expect(inviteOfferLine(0, 2)).toBe("You get 2 stamps when they first visit.");
    expect(inviteOfferLine(0, 0)).toBe("Share your link with them.");
  });

  it("tells each side of a referral what their bonus was for", () => {
    const base = { stampsDelta: 1, title: "+1 stamp, friend bonus", detail: null, rewardTitle: null };
    expect(customerHistoryText({ ...base, type: "referral_bonus", referralRole: "friend" }).title).toBe(
      "Friend's invite bonus: +1 stamp",
    );
    expect(customerHistoryText({ ...base, type: "referral_bonus", stampsDelta: 2, referralRole: "referrer" }).title).toBe(
      "A friend you invited visited: +2 stamps",
    );
  });

  it("writes share text and progress", () => {
    expect(inviteShareText("The Library Café", 2)).toBe("Join me at The Library Café on Loop. You'll start with 2 stamps.");
    expect(inviteShareText("Noodle Theory", 0)).toBe("Join me at Noodle Theory on Loop.");
    expect(inviteProgressLine(0, 0)).toBeNull();
    expect(inviteProgressLine(1, 0)).toBe("1 friend joined");
    expect(inviteProgressLine(3, 1)).toBe("3 friends joined · 1 bonus earned");
    expect(inviteProgressLine(3, 2)).toBe("3 friends joined · 2 bonuses earned");
  });
});
