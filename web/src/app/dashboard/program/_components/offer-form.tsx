"use client";

import { useActionState, useEffect, useState } from "react";
import { useDialog } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { OfferKind } from "@/lib/db/json-types";
import { createOfferAction } from "../actions";

type KindOption = { value: OfferKind; label: string; help: string; valueLabel: string | null };

const KINDS: KindOption[] = [
  { value: "double_stamps", label: "Double stamps", help: "Every visit earns twice the stamps. Applied automatically at the tap.", valueLabel: null },
  { value: "bonus_stamps", label: "Bonus stamps", help: "Extra stamps on top of the visit's stamps. Applied automatically at the tap.", valueLabel: "Bonus stamps" },
  { value: "free_item", label: "Free item", help: "Staff see it at the tap and hand the item over.", valueLabel: null },
  { value: "percent_off", label: "Percent off", help: "Staff see it at the tap and take the discount off at the till.", valueLabel: "Percent off" },
  { value: "bogo", label: "Buy one, get one", help: "Staff see it at the tap and hand over the second item.", valueLabel: null },
];

type Props = {
  /** "Now" in the business's time zone, as a datetime-local value. */
  defaultStart: string;
  timeZoneLabel: string;
};

export function CreateOfferForm({ defaultStart, timeZoneLabel }: Props) {
  const [state, action] = useActionState(createOfferAction, null);
  const { close } = useDialog();
  const echoed = state && !state.ok ? state.values : undefined;
  const [kind, setKind] = useState<OfferKind>((echoed?.kind as OfferKind | undefined) ?? "double_stamps");
  const selected = KINDS.find((option) => option.value === kind) ?? KINDS[0];
  const errors = state?.fields ?? {};

  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form action={action} className="flex flex-col gap-4">
      {state && !state.ok && state.message ? <FormMessage tone="error">{state.message}</FormMessage> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What it gives" htmlFor="offer-kind" error={errors.kind} hint={selected.help} className="sm:col-span-2">
          <Select id="offer-kind" name="kind" value={kind} onChange={(event) => setKind(event.target.value as OfferKind)}>
            {KINDS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title" htmlFor="offer-title" error={errors.title} hint="Short, like &quot;Double stamps week&quot;.">
          <Input id="offer-title" name="title" required maxLength={40} defaultValue={echoed?.title ?? ""} />
        </Field>
        {selected.valueLabel ? (
          <Field label={selected.valueLabel} htmlFor="offer-value" error={errors.value}>
            <Input
              id="offer-value"
              name="value"
              inputMode="numeric"
              required
              defaultValue={echoed?.value ?? (kind === "percent_off" ? "10" : "1")}
            />
          </Field>
        ) : (
          <input type="hidden" name="value" value="0" />
        )}
        <Field
          label="What customers see"
          htmlFor="offer-description"
          error={errors.description}
          hint="One sentence. Shown on their card and at the tap."
          className="sm:col-span-2"
        >
          <Input
            id="offer-description"
            name="description"
            required
            maxLength={140}
            placeholder="Earn 2 stamps on every visit this week."
            defaultValue={echoed?.description ?? ""}
          />
        </Field>
        <Field label="Starts" htmlFor="offer-starts" error={errors.startsAt} hint={timeZoneLabel}>
          <Input id="offer-starts" name="startsAt" type="datetime-local" defaultValue={echoed?.startsAt ?? defaultStart} />
        </Field>
        <Field label="Ends" htmlFor="offer-ends" error={errors.endsAt} hint="Leave empty to run until you end it.">
          <Input id="offer-ends" name="endsAt" type="datetime-local" defaultValue={echoed?.endsAt ?? ""} />
        </Field>
        <Field
          label="Uses per customer"
          htmlFor="offer-limit"
          error={errors.limitPerCard}
          hint="How many visits it applies to for one person."
        >
          <Input id="offer-limit" name="limitPerCard" inputMode="numeric" required defaultValue={echoed?.limitPerCard ?? "1"} />
        </Field>
      </div>
      <p className="text-[13px] text-muted">
        An offer applies at the tap for every member while it runs. It doesn&apos;t send a message by itself; announce
        it with a broadcast from Campaigns.
      </p>
      <SubmitButton pendingLabel="Creating…">Create offer</SubmitButton>
    </form>
  );
}
