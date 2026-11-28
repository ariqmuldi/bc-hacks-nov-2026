"use client";

import { useActionState, useEffect } from "react";
import { useDialog } from "@/components/ui/dialog";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { addManagerAction, addStaffAction, changePinAction } from "../actions";

const PIN_HINT = "4 to 6 digits. Each person needs their own, so their stamps show under their name.";

export function AddStaffForm() {
  const [state, action] = useActionState(addStaffAction, null);
  const { close } = useDialog();
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form action={action} className="flex flex-col gap-4">
      {state && !state.ok && state.message ? <FormMessage tone="error">{state.message}</FormMessage> : null}
      <Field label="Name" htmlFor="staff-name" error={state?.fields?.name} hint="Shown in the activity log next to what they do.">
        <Input id="staff-name" name="name" required maxLength={40} placeholder="Maya" defaultValue={state?.values?.name ?? ""} />
      </Field>
      <Field label="PIN" htmlFor="staff-pin" error={state?.fields?.pin} hint={PIN_HINT}>
        <Input
          id="staff-pin"
          name="pin"
          required
          inputMode="numeric"
          pattern="\d{4,6}"
          maxLength={6}
          autoComplete="off"
          placeholder="e.g. 4821"
          defaultValue={state?.values?.pin ?? ""}
        />
      </Field>
      <SubmitButton pendingLabel="Adding…">Add staff member</SubmitButton>
    </form>
  );
}

export function ChangePinForm({ staffId, name }: { staffId: string; name: string }) {
  const [state, action] = useActionState(changePinAction, null);
  const { close } = useDialog();
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="staffId" value={staffId} />
      {state && !state.ok && state.message ? <FormMessage tone="error">{state.message}</FormMessage> : null}
      <Field
        label={`New PIN for ${name}`}
        htmlFor={`pin-${staffId}`}
        error={state?.fields?.pin}
        hint="4 to 6 digits. The old PIN stops working as soon as you save."
      >
        <Input
          id={`pin-${staffId}`}
          name="pin"
          required
          inputMode="numeric"
          pattern="\d{4,6}"
          maxLength={6}
          autoComplete="off"
        />
      </Field>
      <SubmitButton pendingLabel="Saving…">Save PIN</SubmitButton>
    </form>
  );
}

export function AddManagerForm() {
  const [state, action] = useActionState(addManagerAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      {state?.message ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="manager-email" className="text-[13px] font-medium text-ink-2">
          Add a manager by email
        </label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="manager-email"
            name="email"
            type="email"
            required
            placeholder="manager@yourcafe.com"
            defaultValue={state?.values?.email ?? ""}
            aria-describedby="manager-email-help"
            className="min-w-56 flex-1"
          />
          <SubmitButton variant="secondary" pendingLabel="Adding…">
            Add manager
          </SubmitButton>
        </div>
        {state?.fields?.email ? (
          <p id="manager-email-help" role="alert" className="text-[13px] text-bad">
            {state.fields.email}
          </p>
        ) : (
          <p id="manager-email-help" className="text-[13px] text-muted">
            They need a Loop account first. Managers can do everything except change who manages the business.
          </p>
        )}
      </div>
    </form>
  );
}
