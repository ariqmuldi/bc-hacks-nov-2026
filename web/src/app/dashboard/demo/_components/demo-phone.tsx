"use client";

import { Nfc, RotateCcw, WalletCards } from "lucide-react";
import { useState, useTransition } from "react";
import { PhoneFrame } from "@/components/phone";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { forgetThisBrowser, newDemoTap } from "../actions";

/**
 * A phone-sized window onto the real customer pages. "Tap" asks the server for a
 * one-time tap link and opens it in the frame, exactly as a customer's phone would
 * after staff tap it, so the whole flow can be shown on one screen.
 */
export function DemoPhone() {
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [visit, setVisit] = useState(0);
  const [pending, startTransition] = useTransition();

  const tap = () =>
    startTransition(async () => {
      const result = await newDemoTap();
      if (result.ok) {
        setError(null);
        setPath(result.path);
        setVisit((count) => count + 1);
      } else {
        setError(result.message);
      }
    });

  const forget = () =>
    startTransition(async () => {
      await forgetThisBrowser();
      setPath(null);
    });

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="brand" size="lg" onClick={tap} disabled={pending}>
            <Nfc aria-hidden="true" />
            {visit === 0 ? "Tap the phone" : "Tap again"}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            onClick={() => {
              setPath("/wallet");
              setVisit((count) => count + 1);
            }}
            disabled={pending}
          >
            <WalletCards aria-hidden="true" />
            Open my cards
          </Button>
          <Button variant="ghost" size="lg" onClick={forget} disabled={pending}>
            <RotateCcw aria-hidden="true" />
            Start over as a new customer
          </Button>
        </div>
        {error ? <FormMessage tone="error">{error}</FormMessage> : null}
        <ol className="flex flex-col gap-1.5 text-sm text-ink-2">
          <li>1. Tap the phone to join.</li>
          <li>2. Tap again: the cooldown refuses it.</li>
          <li>3. See it in Live activity on Home.</li>
        </ol>
      </div>

      <PhoneFrame>
        {path ? (
          <iframe
            // A new key reloads the frame even when the link is the same as last time.
            key={visit}
            src={path}
            title="Customer phone"
            className="h-full w-full border-0 bg-canvas"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <Nfc className="size-8 text-faint" aria-hidden="true" />
            <p className="text-sm text-muted">Press &ldquo;Tap the phone&rdquo; to begin.</p>
          </div>
        )}
      </PhoneFrame>
    </div>
  );
}
