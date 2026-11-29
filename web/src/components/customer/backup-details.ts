// Validation for the optional details a customer can add to their card (SEC-09).
// Pure, so the rules are tested without a server.
import { z } from "zod";
import { isValidBirthday } from "./tap-copy";

export type BackupInput = {
  firstName: string;
  phone: string;
  email: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
};

export type BackupDetails = {
  displayName: string | null;
  phone: string | null;
  email: string | null;
  birthdayMonth: number | null;
  birthdayDay: number | null;
};

export type BackupParse = { ok: true; details: BackupDetails } | { ok: false; fields: Record<string, string> };

const schema = z.object({
  firstName: z.string().trim().max(40, "Keep it under 40 characters."),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || (/^\+?[0-9 ().-]{7,22}$/.test(value) && value.replace(/\D/g, "").length >= 7),
      "Enter a phone number with at least 7 digits.",
    ),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]),
});

/** Checks the details form. An empty field means "remove what was stored", never an error. */
export function parseBackupDetails(input: BackupInput): BackupParse {
  const parsed = schema.safeParse({
    firstName: input.firstName,
    phone: input.phone,
    email: input.email.trim(),
  });
  const fields: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  if (!isValidBirthday(input.birthdayMonth, input.birthdayDay)) {
    fields.birthday =
      input.birthdayMonth === null || input.birthdayDay === null
        ? "Pick both a month and a day, or leave both empty."
        : "That day doesn't exist in that month.";
  }
  if (!parsed.success || Object.keys(fields).length > 0) return { ok: false, fields };
  return {
    ok: true,
    details: {
      displayName: parsed.data.firstName.replace(/\s+/g, " ") || null,
      phone: parsed.data.phone || null,
      email: parsed.data.email.toLowerCase() || null,
      birthdayMonth: input.birthdayMonth,
      birthdayDay: input.birthdayDay,
    },
  };
}
