"use client";

import { useActionState, useEffect, useTransition } from "react";
import { useDialog } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { assignTapKeyAction, createTapKeyAction, renameTapKeyAction } from "../actions";

const MODES = [
  {
    value: "static",
    title: "Plain NFC sticker",
    body: "Any NFC tag (NTAG213/215). Cheapest and works today, but its link can be copied.",
  },
  {
    value: "secure",
    title: "Secure tag (NTAG 424 DNA)",
    body: "Makes a new one-time code on every tap, so a copied link is rejected.",
  },
];

export function CreateTapKeyForm() {
  const [state, action] = useActionState(createTapKeyAction, null);
  const { close } = useDialog();
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form action={action} className="flex flex-col gap-4">
      {state && !state.ok && state.message ? <FormMessage tone="error">{state.message}</FormMessage> : null}
      <Field label="Name" htmlFor="tap-key-name" error={state?.fields?.name} hint="Where it lives or who carries it.">
        <Input
          id="tap-key-name"
          name="name"
          required
          maxLength={40}
          placeholder="Front counter"
          defaultValue={state?.values?.name ?? ""}
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Kind of tag</legend>
        {MODES.map((mode) => (
          <label
            key={mode.value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border border-line-strong p-3",
              "has-checked:border-ink has-checked:bg-sunken",
            )}
          >
            <input
              type="radio"
              name="mode"
              value={mode.value}
              defaultChecked={(state?.values?.mode ?? "static") === mode.value}
              className="mt-1 accent-ink"
            />
            <span>
              <span className="block text-sm font-medium text-ink">{mode.title}</span>
              <span className="block text-[13px] text-muted">{mode.body}</span>
            </span>
          </label>
        ))}
        {state?.fields?.mode ? (
          <p role="alert" className="text-[13px] text-bad">
            {state.fields.mode}
          </p>
        ) : null}
      </fieldset>
      <SubmitButton pendingLabel="Adding…">Add tap key</SubmitButton>
    </form>
  );
}

export function RenameTapKeyForm({ tapKeyId, name }: { tapKeyId: string; name: string }) {
  const [state, action] = useActionState(renameTapKeyAction, null);
  const { close } = useDialog();
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="tapKeyId" value={tapKeyId} />
      {state && !state.ok && state.message ? <FormMessage tone="error">{state.message}</FormMessage> : null}
      <Field label="Name" htmlFor={`rename-${tapKeyId}`} error={state?.fields?.name}>
        <Input id={`rename-${tapKeyId}`} name="name" required maxLength={40} defaultValue={state?.values?.name ?? name} />
      </Field>
      <SubmitButton pendingLabel="Saving…">Save name</SubmitButton>
    </form>
  );
}

type AssignProps = {
  tapKeyId: string;
  staffId: string | null;
  staff: Array<{ id: string; name: string }>;
};

/** Picks who carries a key. Saves as soon as the choice changes. */
export function AssignStaffSelect({ tapKeyId, staffId, staff }: AssignProps) {
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      Carried by
      <Select
        aria-label="Staff member who carries this key"
        className="h-8 w-44 text-[13px]"
        value={staffId ?? ""}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value || null;
          startTransition(() => assignTapKeyAction(tapKeyId, next));
        }}
      >
        <option value="">Anyone at this location</option>
        {staff.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </Select>
    </label>
  );
}
