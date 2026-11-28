"use client";

import { useActionState } from "react";
import { Check } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { joinWaitlist, type WaitlistState } from "../actions";

const INITIAL: WaitlistState = { status: "idle" };

export function WaitlistForm() {
  const [state, action] = useActionState(joinWaitlist, INITIAL);

  if (state.status === "joined") {
    return (
      <p
        className="inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 text-[15px] font-medium text-ink"
        role="status"
      >
        <Check className="size-4" aria-hidden />
        You&apos;re on the list. We&apos;ll email you when your spot opens.
      </p>
    );
  }

  return (
    <form action={action} className="flex w-full max-w-md flex-col gap-2">
      <div className="flex flex-col gap-2 rounded-[1.75rem] border border-line-strong bg-surface p-1.5 shadow-card sm:flex-row sm:rounded-full">
        <label htmlFor="waitlist-email" className="sr-only">
          Email address
        </label>
        <input
          id="waitlist-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          className="h-11 min-w-0 flex-1 rounded-full bg-transparent px-4 text-[15px] text-ink placeholder:text-muted focus:outline-none"
        />
        <SubmitButton size="lg" className="h-11" pendingLabel="Joining…">
          Join the waitlist
        </SubmitButton>
      </div>
      {state.status === "error" ? (
        <p className="px-4 text-sm text-coral-deep" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
