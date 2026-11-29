"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Checkbox, Field, FormMessage, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { BusinessHours, BusinessSettings, Category } from "@/lib/db/json-types";
import { WEEKDAY_NAMES } from "@/lib/time";
import { saveGuardrailsAction, saveProfileAction } from "../actions";

export type ProfileValues = {
  name: string;
  category: Category;
  tagline: string;
  description: string;
  address: string;
  city: string;
  latitude: string;
  longitude: string;
  phone: string;
  website: string;
  avgOrderValue: string;
  hours: BusinessHours;
};

type ProfileProps = { initial: ProfileValues; categories: Array<{ value: Category; label: string }> };

// Monday first reads more naturally for opening hours; the stored order is Sunday first.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function ProfileForm({ initial, categories }: ProfileProps) {
  const [state, action] = useActionState(saveProfileAction, null);
  // After a failed save the form is reset, so fall back to what was just submitted.
  const echoed = state && !state.ok ? state.values : undefined;
  const value = (name: Exclude<keyof ProfileValues, "hours">) => echoed?.[name] ?? initial[name];
  const errors = state?.fields ?? {};

  return (
    <form action={action} className="flex flex-col gap-6">
      {state?.message ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" htmlFor="name" error={errors.name}>
          <Input id="name" name="name" required maxLength={60} defaultValue={value("name")} />
        </Field>
        <Field label="Category" htmlFor="category" error={errors.category} hint="Decides where you show up in the Loop app.">
          <Select id="category" name="category" defaultValue={value("category")}>
            {categories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Tagline"
          htmlFor="tagline"
          error={errors.tagline}
          hint="One line under your name in the app."
          className="sm:col-span-2"
        >
          <Input id="tagline" name="tagline" maxLength={80} defaultValue={value("tagline")} />
        </Field>
        <Field label="Description" htmlFor="description" error={errors.description} className="sm:col-span-2">
          <Textarea id="description" name="description" maxLength={600} defaultValue={value("description")} />
        </Field>
      </div>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-ink">Where to find you</legend>
        <Field label="Street address" htmlFor="address" error={errors.address}>
          <Input id="address" name="address" maxLength={120} autoComplete="street-address" defaultValue={value("address")} />
        </Field>
        <Field label="City" htmlFor="city" error={errors.city}>
          <Input id="city" name="city" maxLength={80} defaultValue={value("city")} />
        </Field>
        <Field label="Phone" htmlFor="phone" error={errors.phone}>
          <Input id="phone" name="phone" type="tel" maxLength={30} autoComplete="tel" defaultValue={value("phone")} />
        </Field>
        <Field label="Website" htmlFor="website" error={errors.website}>
          <Input id="website" name="website" inputMode="url" maxLength={200} placeholder="yourcafe.com" defaultValue={value("website")} />
        </Field>
        <details className="rounded-xl border border-line sm:col-span-2" open={Boolean(errors.latitude || errors.longitude) || undefined}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink-2 hover:bg-sunken">Adjust map pin</summary>
          <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
            <Field
              label="Latitude"
              htmlFor="latitude"
              error={errors.latitude}
              hint="Used for the map pin and distance in the app."
            >
              <Input id="latitude" name="latitude" inputMode="decimal" placeholder="49.2676" defaultValue={value("latitude")} />
            </Field>
            <Field
              label="Longitude"
              htmlFor="longitude"
              error={errors.longitude}
              hint="In Google Maps, right-click your door and copy the two numbers."
            >
              <Input id="longitude" name="longitude" inputMode="decimal" placeholder="-123.2529" defaultValue={value("longitude")} />
            </Field>
          </div>
        </details>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold text-ink">Opening hours</legend>
        <p className="mt-0.5 mb-3 text-[13px] text-muted">
          Shown in the app and on the back of the card. For a late night, set a closing time after midnight (for
          example 18:00 to 02:00).
        </p>
        {errors.hours ? (
          <p role="alert" className="mb-2 text-[13px] text-bad">
            {errors.hours}
          </p>
        ) : null}
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
          {DAY_ORDER.map((day) => {
            const stored = initial.hours[day] ?? { opens: null, closes: null };
            const closed = echoed ? `hours.${day}.closed` in echoed : !stored.opens || !stored.closes;
            const opens = echoed?.[`hours.${day}.opens`] ?? stored.opens ?? "";
            const closes = echoed?.[`hours.${day}.closes`] ?? stored.closes ?? "";
            return (
              <li key={day} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
                <span className="w-24 text-sm font-medium text-ink">{WEEKDAY_NAMES[day]}</span>
                <label className="flex items-center gap-1.5 text-[13px] text-muted">
                  <span className="sr-only">{WEEKDAY_NAMES[day]} </span>Opens
                  <Input type="time" name={`hours.${day}.opens`} defaultValue={opens} className="h-9 w-32" />
                </label>
                <label className="flex items-center gap-1.5 text-[13px] text-muted">
                  <span className="sr-only">{WEEKDAY_NAMES[day]} </span>Closes
                  <Input type="time" name={`hours.${day}.closes`} defaultValue={closes} className="h-9 w-32" />
                </label>
                <label className="flex items-center gap-2 text-[13px] text-ink-2">
                  <input
                    type="checkbox"
                    name={`hours.${day}.closed`}
                    defaultChecked={closed}
                    className="size-4 rounded border-line-strong accent-ink"
                  />
                  Closed<span className="sr-only"> on {WEEKDAY_NAMES[day]}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <Field
        label="Average order value"
        htmlFor="avgOrderValue"
        error={errors.avgOrderValue}
        hint="Used to estimate revenue when staff don't enter an amount. A typical single order, in dollars."
        className="max-w-xs"
      >
        <Input id="avgOrderValue" name="avgOrderValue" inputMode="decimal" required defaultValue={value("avgOrderValue")} />
      </Field>

      <div>
        <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
      </div>
    </form>
  );
}

type GuardrailsProps = { settings: BusinessSettings; platformMax: number };

const hourLabel = (hour: number) => {
  const suffix = hour >= 12 ? "pm" : "am";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:00 ${suffix}`;
};

export function GuardrailsForm({ settings, platformMax }: GuardrailsProps) {
  const [state, action] = useActionState(saveGuardrailsAction, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const errors = state?.fields ?? {};
  const hours = Array.from({ length: 24 }, (_, hour) => hour);

  return (
    <form action={action} className="flex flex-col gap-5">
      {state?.message ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}

      <Field
        label="Promotions per customer, per week"
        htmlFor="marketingCapPerWeek"
        error={errors.marketingCapPerWeek}
        hint={`Stamp and reward updates don't count. Loop never allows more than ${platformMax}, because every unwanted message risks a deleted card.`}
        className="max-w-md"
      >
        <Select
          id="marketingCapPerWeek"
          name="marketingCapPerWeek"
          defaultValue={echoed?.marketingCapPerWeek ?? String(settings.marketingCapPerWeek)}
        >
          {Array.from({ length: platformMax + 1 }, (_, count) => (
            <option key={count} value={count}>
              {count === 0 ? "None (promotions off)" : count === 1 ? "1 a week" : `${count} a week`}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset className="grid max-w-md grid-cols-2 gap-4">
        <legend className="mb-1 text-[13px] font-medium text-ink-2">Quiet hours</legend>
        <Field label="No messages from" htmlFor="quietHoursStart" error={errors.quietHoursStart}>
          <Select
            id="quietHoursStart"
            name="quietHoursStart"
            defaultValue={echoed?.quietHoursStart ?? String(settings.quietHoursStart)}
          >
            {hours.map((hour) => (
              <option key={hour} value={hour}>
                {hourLabel(hour)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Until" htmlFor="quietHoursEnd" error={errors.quietHoursEnd}>
          <Select id="quietHoursEnd" name="quietHoursEnd" defaultValue={echoed?.quietHoursEnd ?? String(settings.quietHoursEnd)}>
            {hours.map((hour) => (
              <option key={hour} value={hour}>
                {hourLabel(hour)}
              </option>
            ))}
          </Select>
        </Field>
        <p className="col-span-2 -mt-2 text-[13px] text-muted">
          Messages that come due overnight wait and go out when quiet hours end. A stamp confirmation still arrives
          right away, because the customer just tapped.
        </p>
      </fieldset>

      <div className="grid max-w-2xl gap-4 sm:grid-cols-3">
        <Field
          label="Holdout group (%)"
          htmlFor="holdoutPercent"
          error={errors.holdoutPercent}
          hint={
            <>
              Default for new promotions: the share of the audience that gets nothing, so you can see what the message
              really changed. Existing promotions keep their own; change one on its page in{" "}
              <Link href="/dashboard/promotions" className="text-ink underline underline-offset-2 hover:text-ink-2">
                Promotions
              </Link>
              .
            </>
          }
        >
          <Input
            id="holdoutPercent"
            name="holdoutPercent"
            inputMode="numeric"
            defaultValue={echoed?.holdoutPercent ?? String(settings.holdoutPercent)}
          />
        </Field>
        <Field
          label="Conversion window (days)"
          htmlFor="conversionWindowDays"
          error={errors.conversionWindowDays}
          hint="Default for new promotions: a visit this soon after a message counts toward that promotion. Existing promotions keep the window they started with."
        >
          <Input
            id="conversionWindowDays"
            name="conversionWindowDays"
            inputMode="numeric"
            defaultValue={echoed?.conversionWindowDays ?? String(settings.conversionWindowDays)}
          />
        </Field>
        <Field
          label="Auto-pause at removals (%)"
          htmlFor="removalPausePercent"
          error={errors.removalPausePercent}
          hint="A promotion pauses itself if this share of recipients delete their card within 48 hours."
        >
          <Input
            id="removalPausePercent"
            name="removalPausePercent"
            inputMode="decimal"
            defaultValue={echoed?.removalPausePercent ?? String(settings.removalPausePercent)}
          />
        </Field>
      </div>

      <Checkbox
        id="showPoweredBy"
        name="showPoweredBy"
        defaultChecked={echoed ? "showPoweredBy" in echoed : settings.showPoweredBy}
        label={'Show "Powered by Loop" on the back of the card'}
        description="A small line next to the link to the Loop app."
      />

      <div>
        <SubmitButton pendingLabel="Saving…">Save limits</SubmitButton>
      </div>
    </form>
  );
}
