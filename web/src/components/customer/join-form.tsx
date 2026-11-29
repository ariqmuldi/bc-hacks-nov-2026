"use client";

import Link from "next/link";
import { useState } from "react";
import { Checkbox, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { MONTHS, daysInMonth } from "./tap-copy";
import type { BrandView, JoinDetails } from "./types";

type Props = {
  brand: BrandView;
  /** Text on the one primary button, e.g. "Add to Apple Wallet". */
  submitLabel: string;
  /** Joins the program. Resolves to a message when it failed, or null when it worked. */
  onJoin: (details: JoinDetails) => Promise<string | null>;
  /** loop:// link for people who already have the app; hidden when it can't work. */
  appLink?: string | null;
};

/**
 * The join screen's form (PRD §7.1): one primary button, with a first name and a
 * birthday as clearly optional extras, and a plain consent line for promotions
 * (SEC-08). Nothing here is required to get a card (SEC-09).
 */
export function JoinForm({ brand, submitLabel, onJoin, appLink }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const dayCount = month ? daysInMonth(Number(month)) : 31;

  const action = async (formData: FormData) => {
    const birthdayMonth = Number(formData.get("birthdayMonth")) || null;
    const birthdayDay = Number(formData.get("birthdayDay")) || null;
    const message = await onJoin({
      firstName: String(formData.get("firstName") ?? ""),
      birthdayMonth: birthdayMonth && birthdayDay ? birthdayMonth : null,
      birthdayDay: birthdayMonth && birthdayDay ? birthdayDay : null,
      marketingOptIn: formData.get("marketingOptIn") === "on",
    });
    setError(message);
  };

  return (
    <form action={action} className="flex flex-col gap-4">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}

      <SubmitButton size="lg" variant="brand" className="h-14 w-full text-[17px]" pendingLabel="Adding your card…">
        {submitLabel}
      </SubmitButton>

      <Checkbox
        id="marketingOptIn"
        name="marketingOptIn"
        defaultChecked
        label={`Send me offers from ${brand.name}`}
        description="A few messages a week at most. You can turn this off anytime and keep your card."
      />

      <details className="group rounded-2xl border border-line px-4 py-3">
        <summary className="cursor-pointer list-none text-sm font-medium text-ink-2 [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Add your name{brand.birthdayTreat ? " or birthday" : ""} (optional)</span>
          <span className="hidden group-open:inline">Optional details</span>
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="firstName" className="text-[13px] font-medium text-ink-2">
              First name
            </label>
            <Input id="firstName" name="firstName" autoComplete="given-name" maxLength={40} placeholder="Sam" />
            <p className="text-[13px] text-muted">So the team can greet you by name.</p>
          </div>
          {brand.birthdayTreat ? (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="text-[13px] font-medium text-ink-2">Birthday</legend>
              <div className="mt-1.5 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2">
                <Select
                  name="birthdayMonth"
                  aria-label="Birthday month"
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                >
                  <option value="">Month</option>
                  {MONTHS.map((name, index) => (
                    <option key={name} value={index + 1}>
                      {name}
                    </option>
                  ))}
                </Select>
                <Select name="birthdayDay" aria-label="Birthday day" defaultValue="">
                  <option value="">Day</option>
                  {Array.from({ length: dayCount }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1}
                    </option>
                  ))}
                </Select>
              </div>
              <p className="text-[13px] text-muted">For a birthday treat from {brand.name}. No year needed.</p>
            </fieldset>
          ) : null}
        </div>
      </details>

      <p className="text-[13px] leading-relaxed text-muted">
        No app or account needed. Your card shows your stamps and rewards, and {brand.name} only sees what you
        choose to share.{" "}
        <Link href="/privacy" className="underline underline-offset-2">
          How we handle your data
        </Link>
      </p>

      {appLink ? (
        <a href={appLink} className="text-center text-[13px] text-muted underline underline-offset-2">
          Have the Loop app? Open this tap there
        </a>
      ) : null}
    </form>
  );
}
