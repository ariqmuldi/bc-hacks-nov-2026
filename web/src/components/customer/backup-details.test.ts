import { describe, expect, it } from "vitest";
import { parseBackupDetails } from "./backup-details";

const empty = { firstName: "", phone: "", email: "", birthdayMonth: null, birthdayDay: null };

describe("parseBackupDetails", () => {
  it("treats empty fields as 'remove what was stored'", () => {
    expect(parseBackupDetails(empty)).toEqual({
      ok: true,
      details: { displayName: null, phone: null, email: null, birthdayMonth: null, birthdayDay: null },
    });
  });

  it("tidies what it keeps", () => {
    const result = parseBackupDetails({
      firstName: "  Sam   Lee ",
      phone: " +1 (604) 555-0123 ",
      email: " Sam@Example.COM ",
      birthdayMonth: 2,
      birthdayDay: 29,
    });
    expect(result).toEqual({
      ok: true,
      details: {
        displayName: "Sam Lee",
        phone: "+1 (604) 555-0123",
        email: "sam@example.com",
        birthdayMonth: 2,
        birthdayDay: 29,
      },
    });
  });

  it("rejects things that aren't a phone number or an email", () => {
    const result = parseBackupDetails({ ...empty, phone: "call me", email: "not-an-email" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fields).sort()).toEqual(["email", "phone"]);
    // Punctuation alone isn't a number.
    expect(parseBackupDetails({ ...empty, phone: "(---) ---" }).ok).toBe(false);
    expect(parseBackupDetails({ ...empty, phone: "5550123" }).ok).toBe(true);
  });

  it("needs a whole, real birthday", () => {
    const half = parseBackupDetails({ ...empty, birthdayMonth: 3 });
    expect(half).toEqual({ ok: false, fields: { birthday: "Pick both a month and a day, or leave both empty." } });
    const impossible = parseBackupDetails({ ...empty, birthdayMonth: 4, birthdayDay: 31 });
    expect(impossible).toEqual({ ok: false, fields: { birthday: "That day doesn't exist in that month." } });
  });

  it("limits the name length", () => {
    const result = parseBackupDetails({ ...empty, firstName: "x".repeat(41) });
    expect(result).toEqual({ ok: false, fields: { firstName: "Keep it under 40 characters." } });
  });
});
