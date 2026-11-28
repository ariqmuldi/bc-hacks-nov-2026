"use client";

import { Delete } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { signInWithPin } from "../actions";

const MAX_DIGITS = 6;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** PIN entry with large keys for a counter phone or tablet. A hardware keyboard works too. */
export function PinPad({ slug }: { slug: string }) {
  const [state, action] = useActionState(signInWithPin, null);
  const [pin, setPin] = useState("");
  const press = (digit: string) => setPin((value) => (value.length < MAX_DIGITS ? value + digit : value));

  return (
    <form action={action} className="flex w-full max-w-xs flex-col items-center gap-5">
      <input type="hidden" name="slug" value={slug} />
      <label htmlFor="pin" className="text-sm font-medium text-ink-2">
        Enter your staff PIN
      </label>
      <input
        id="pin"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        maxLength={MAX_DIGITS}
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, MAX_DIGITS))}
        aria-describedby="pin-help"
        className="h-14 w-full rounded-2xl border border-line-strong bg-surface text-center text-3xl tracking-[0.5em] text-ink focus:border-series-1 focus:outline-none focus:ring-2 focus:ring-series-1/20"
      />
      <p id="pin-help" className="-mt-3 text-[13px] text-muted">
        4 to 6 digits. Your manager sets it on the Team page.
      </p>
      {state?.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
      <div className="grid w-full grid-cols-3 gap-2.5">
        {KEYS.map((digit) => (
          <PadKey key={digit} onPress={() => press(digit)} label={digit} />
        ))}
        <span />
        <PadKey onPress={() => press("0")} label="0" />
        <button
          type="button"
          aria-label="Delete last digit"
          onClick={() => setPin((value) => value.slice(0, -1))}
          className="flex h-16 items-center justify-center rounded-2xl text-ink-2 hover:bg-sunken active:bg-line"
        >
          <Delete className="size-6" aria-hidden="true" />
        </button>
      </div>
      <SubmitButton size="lg" className="w-full" pendingLabel="Checking…" disabled={pin.length < 4}>
        Sign in
      </SubmitButton>
    </form>
  );
}

function PadKey({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        "flex h-16 items-center justify-center rounded-2xl border border-line bg-surface text-2xl font-medium text-ink",
        "shadow-card transition-colors hover:bg-sunken active:bg-line",
      )}
    >
      {label}
    </button>
  );
}
