"use client";

import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { requestLink, type SignInState } from "../actions";

const INITIAL: SignInState = { status: "idle" };

export function EmailForm() {
  const [state, action] = useActionState(requestLink, INITIAL);

  if (state.status === "sent") {
    return (
      <Notice tone="good" className="flex items-start gap-3">
        <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          We sent a sign-in link to <strong>{state.email}</strong>. It works once and expires in 15
          minutes.
        </span>
      </Notice>
    );
  }

  if (state.status === "screen") {
    return (
      <Notice tone="info" className="flex flex-col gap-3">
        <span>
          Email isn&apos;t set up on this server, so here is the link we would have sent to{" "}
          <strong>{state.email}</strong>.
        </span>
        {/* A plain anchor on purpose: this URL is a route handler that sets the session cookie. */}
        <a
          href={state.url}
          className="inline-flex h-10 items-center justify-center rounded-full bg-ink px-4 text-sm font-medium text-paper hover:bg-ink-soft"
        >
          Open my sign-in link
        </a>
      </Notice>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
      </Field>
      {state.status === "error" ? (
        <p className="text-sm text-coral-deep" role="alert">
          {state.message}
        </p>
      ) : null}
      <SubmitButton size="lg" pendingLabel="Sending…">
        Email me a sign-in link
      </SubmitButton>
    </form>
  );
}
