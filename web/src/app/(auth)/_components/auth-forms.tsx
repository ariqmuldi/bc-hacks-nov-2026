"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { login, signup } from "../actions";

export function LoginForm({ next }: { next: string | null }) {
  const [state, action] = useActionState(login, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state?.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
      <Field label="Email" htmlFor="email" error={state?.fields?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@yourcafe.com" />
      </Field>
      <Field label="Password" htmlFor="password" error={state?.fields?.password}>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <SubmitButton size="lg" pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}

export function SignupForm() {
  const [state, action] = useActionState(signup, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
      <Field label="Your name" htmlFor="name" error={state?.fields?.name}>
        <Input id="name" name="name" autoComplete="name" required placeholder="Jamie Rivera" />
      </Field>
      <Field label="Work email" htmlFor="email" error={state?.fields?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@yourcafe.com" />
      </Field>
      <Field
        label="Password"
        htmlFor="password"
        error={state?.fields?.password}
        hint="At least 8 characters."
      >
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <SubmitButton size="lg" variant="brand" pendingLabel="Creating your account…">
        Create account
      </SubmitButton>
    </form>
  );
}
