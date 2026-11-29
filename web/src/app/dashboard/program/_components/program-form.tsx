"use client";

import { useState, useTransition } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/field";
import type { ProgramFormValues } from "@/lib/services/setup-forms";
import { previewProgramAction, saveProgramAction } from "../actions";
import { RewardLineNotice } from "./reward-line-notice";

type Review = { changes: string[]; impact: string[]; rewardLine?: { current: string; suggested: string } };
type Notice = { tone: "success" | "error" | "info"; text: string };

/**
 * The loyalty rules. Saving is two steps on purpose: "Review changes" shows what will
 * change and who it touches, then "Save" applies it (PROG-07).
 */
export function ProgramForm({ initial }: { initial: ProgramFormValues }) {
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState<Review | null>(null);
  const [updateRewardLine, setUpdateRewardLine] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (name: keyof ProgramFormValues) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    // Any edit makes an earlier review out of date.
    setReview(null);
    setNotice(null);
  };
  const dirty = (Object.keys(values) as Array<keyof ProgramFormValues>).some((key) => values[key] !== saved[key]);

  const onReview = () => {
    startTransition(async () => {
      const result = await previewProgramAction(values);
      if (!result.ok) {
        setErrors(result.fields);
        setNotice({ tone: "error", text: result.message });
        return;
      }
      setErrors({});
      if (result.changes.length === 0) {
        setNotice({ tone: "info", text: "Nothing has changed since the last save." });
        return;
      }
      setNotice(null);
      setUpdateRewardLine(false);
      setReview({ changes: result.changes, impact: result.impact, rewardLine: result.rewardLine });
    });
  };

  const onSave = () => {
    startTransition(async () => {
      const result = await saveProgramAction(values, {
        updateRewardLine: review?.rewardLine !== undefined && updateRewardLine,
      });
      if (!result?.ok) {
        setErrors(result?.fields ?? {});
        setNotice({ tone: "error", text: result?.message ?? "That didn't save. Try again." });
        setReview(null);
        return;
      }
      setSaved(values);
      setReview(null);
      setNotice({ tone: "success", text: result.message ?? "Saved." });
    });
  };

  const input = (
    name: keyof ProgramFormValues,
    label: string,
    options: { hint?: ReactNode; inputMode?: "numeric" | "decimal"; maxLength?: number; prefix?: string } = {},
  ) => (
    <Field label={label} htmlFor={`program-${name}`} error={errors[name]} hint={options.hint}>
      <div className="relative">
        {options.prefix ? (
          <span aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">
            {options.prefix}
          </span>
        ) : null}
        <Input
          id={`program-${name}`}
          value={values[name]}
          inputMode={options.inputMode}
          maxLength={options.maxLength}
          aria-invalid={errors[name] ? true : undefined}
          onChange={(event) => set(name)(event.target.value)}
          className={options.prefix ? "pl-7" : undefined}
        />
      </div>
    </Field>
  );

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-ink">The card</legend>
        {input("name", "Card name", { hint: "Shown as the card's title, like \"Coffee card\".", maxLength: 40 })}
        {input("stampsRequired", "Stamps for a reward", { inputMode: "numeric", hint: "A full card earns the reward." })}
        {input("stampsPerVisit", "Stamps per visit", { inputMode: "numeric", hint: "Usually 1." })}
        {input("welcomeStamps", "Welcome stamps", {
          inputMode: "numeric",
          hint: "Already on the card when someone joins. 1 gets people started.",
        })}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-ink">The reward</legend>
        {input("rewardTitle", "Reward", { hint: "What a full card earns, like \"Free coffee\".", maxLength: 40 })}
        {input("rewardValue", "Worth to the customer", {
          inputMode: "decimal",
          prefix: "$",
          hint: "The menu price. Shown to customers as savings.",
        })}
        {input("rewardCost", "Cost to you", {
          inputMode: "decimal",
          prefix: "$",
          hint: "What giving it away costs. Used for your return on rewards.",
        })}
        {input("rewardExpiryDays", "Reward expires after (days)", {
          inputMode: "numeric",
          hint: "Leave empty for no expiry. Customers get a reminder a week before.",
        })}
        <Field
          label="Reward details"
          htmlFor="program-rewardDescription"
          error={errors.rewardDescription}
          hint={'Optional. Any limits, like "Any size, any milk".'}
          className="sm:col-span-2"
        >
          <Input
            id="program-rewardDescription"
            value={values.rewardDescription}
            maxLength={140}
            onChange={(event) => set("rewardDescription")(event.target.value)}
          />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold text-ink">Fair-play limits</legend>
        {input("cooldownMinutes", "Minutes between taps", {
          inputMode: "numeric",
          hint: "A second tap inside this time doesn't stamp. 30 stops double taps.",
        })}
        {input("dailyMaxStamps", "Most stamps per card, per day", {
          inputMode: "numeric",
          hint: "Covers group orders in staff mode while capping misuse.",
        })}
      </fieldset>

      <Field
        label="Terms"
        htmlFor="program-terms"
        error={errors.terms}
        hint="Shown on the back of the card and in the app. Plain language works best."
      >
        <Textarea
          id="program-terms"
          value={values.terms}
          maxLength={1000}
          onChange={(event) => set("terms")(event.target.value)}
        />
      </Field>

      {notice ? <FormMessage tone={notice.tone}>{notice.text}</FormMessage> : null}

      {review ? (
        <div role="status" className="rounded-2xl border border-line-strong bg-sunken p-4">
          <p className="text-sm font-semibold text-ink">Review before saving</p>
          <ul className="mt-2 list-disc pl-5 text-[13px] text-ink-2">
            {review.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm font-semibold text-ink">What members will notice</p>
          <ul className="mt-1 list-disc pl-5 text-[13px] text-ink-2">
            {review.impact.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {review.rewardLine ? (
            <RewardLineNotice
              current={review.rewardLine.current}
              suggested={review.rewardLine.suggested}
              checked={updateRewardLine}
              onCheckedChange={setUpdateRewardLine}
              disabled={pending}
            />
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={onSave} disabled={pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
            <Button variant="ghost" onClick={() => setReview(null)} disabled={pending}>
              Keep editing
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={onReview} disabled={pending || !dirty}>
            {pending ? "Checking…" : "Review changes"}
          </Button>
          {dirty ? (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setValues(saved);
                setErrors({});
                setNotice(null);
              }}
            >
              Discard edits
            </Button>
          ) : (
            <p className="text-[13px] text-muted">Edit a field to change the rules.</p>
          )}
        </div>
      )}
    </div>
  );
}
