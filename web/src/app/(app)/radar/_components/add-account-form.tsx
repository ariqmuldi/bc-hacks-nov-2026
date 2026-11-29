"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { addAccount, type AddAccountState } from "../actions";

const INITIAL: AddAccountState = { status: "idle" };

export function AddAccountForm() {
  const [state, action] = useActionState(addAccount, INITIAL);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="radar-handle" className="text-sm font-medium text-ink">
        Add an account
      </label>
      <div className="flex gap-2">
        <Input
          id="radar-handle"
          name="handle"
          required
          maxLength={200}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="@username or profile link"
          defaultValue={state.status === "error" ? (state.value ?? "") : ""}
          aria-describedby={state.message ? "radar-handle-message" : undefined}
          aria-invalid={state.status === "error"}
          className="min-w-0 flex-1"
        />
        {/* The trailing ! makes the height win over the button's own size class, to match the input. */}
        <SubmitButton className="h-11! shrink-0" pendingLabel="Adding…">
          <Plus className="size-4" aria-hidden />
          Add
        </SubmitButton>
      </div>
      {state.message ? (
        <p
          id="radar-handle-message"
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "text-sm text-coral-deep" : "text-sm text-lime-deep"}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
