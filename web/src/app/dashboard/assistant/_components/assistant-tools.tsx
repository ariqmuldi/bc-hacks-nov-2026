"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Field, FormMessage, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { MESSAGE_MAX_LENGTH, toFriendlyTags } from "@/lib/domain/message-text";
import type { Digest } from "@/lib/services/assistant";
import { generateCopy, rewriteDigest } from "../actions";

/** `usesDetails` is false when AI is off and the goal's built-in templates ignore "Anything to mention?". */
type GoalOption = { key: string; label: string; usesDetails: boolean };

/** The weekly summary. Starts as the rule-based version; "Rewrite with AI" swaps in Claude's wording. */
export function DigestCard({ initial, aiOn }: { initial: Digest; aiOn: boolean }) {
  const [digest, setDigest] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xl font-semibold tracking-tight text-ink">{digest.headline}</p>
          {digest.source === "ai" ? <p className="mt-0.5 text-[13px] text-muted">Written by AI from your numbers.</p> : null}
        </div>
        {aiOn ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={pending}
            aria-busy={pending}
            onClick={() =>
              startTransition(async () => {
                const next = await rewriteDigest();
                if (next) {
                  setDigest(next);
                  setFailed(false);
                } else {
                  setFailed(true);
                }
              })
            }
          >
            <Sparkles aria-hidden="true" />
            {pending ? "Writing…" : digest.source === "ai" ? "Rewrite again" : "Rewrite with AI"}
          </Button>
        ) : null}
      </div>
      <ul className="flex flex-col gap-2.5">
        {digest.points.map((point) => (
          <li key={point} className="flex gap-3 text-[15px] leading-relaxed text-ink-2">
            <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand" />
            {point}
          </li>
        ))}
      </ul>
      {failed ? <FormMessage tone="info">The AI writer is busy right now. The summary above is still accurate.</FormMessage> : null}
    </div>
  );
}

/** Asks for a goal and a few details, then offers three wordings to send as a campaign. */
export function Copywriter({ goals }: { goals: GoalOption[] }) {
  const [state, action] = useActionState(generateCopy, null);
  const [goalKey, setGoalKey] = useState(goals[0]?.key ?? "");
  const usesDetails = goals.find((goal) => goal.key === goalKey)?.usesDetails ?? true;
  const result = state?.result;
  return (
    <div className="flex flex-col gap-5">
      {/*
        The hint sits in its own grid row under the details box, so the labels, the two
        controls and the button line up in the first row whatever the hint's length.
      */}
      <form action={action} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
        <Field label="What do you want to do?" htmlFor="goal" className="sm:col-start-1 sm:row-start-1">
          <Select id="goal" name="goal" value={goalKey} onChange={(event) => setGoalKey(event.target.value)}>
            {goals.map((goal) => (
              <option key={goal.key} value={goal.key}>
                {goal.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Anything to mention?" htmlFor="details" className="sm:col-start-2 sm:row-start-1">
          <Textarea
            id="details"
            name="details"
            rows={1}
            maxLength={600}
            disabled={!usesDetails}
            aria-describedby="details-hint"
            className="min-h-10 py-2 leading-normal"
            placeholder="Gingerbread latte is back until Dec 24"
          />
        </Field>
        <p id="details-hint" className="-mt-2.5 text-[13px] text-muted sm:col-start-2 sm:row-start-2">
          {usesDetails ? "An offer, a new item, a date. Leave blank for a general message." : "Only used for announcements."}
        </p>
        <SubmitButton pendingLabel="Writing…" className="sm:col-start-3 sm:row-start-1">
          <Sparkles aria-hidden="true" />
          Write options
        </SubmitButton>
      </form>

      {state?.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
      {result?.note ? <FormMessage tone="info">{result.note}</FormMessage> : null}

      {result ? (
        <ul className="flex flex-col gap-3">
          {result.variants.map((variant) => (
            <li key={variant} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
              <p className="min-w-0 flex-1 basis-64 text-[15px] text-ink">{toFriendlyTags(variant)}</p>
              <Badge tone={variant.length > MESSAGE_MAX_LENGTH ? "warn" : "neutral"}>
                {variant.length}/{MESSAGE_MAX_LENGTH}
              </Badge>
              <Link
                href={`/dashboard/promotions?add=1&segment=${result.segment}&body=${encodeURIComponent(variant)}`}
                className={buttonClass("secondary", "sm")}
              >
                Use this
                <ArrowRight aria-hidden="true" />
              </Link>
            </li>
          ))}
          <li className="text-[13px] text-muted">
            {result.source === "ai" ? "Written by AI for your business." : "From Loop's built-in templates."} You review
            the audience and send from the next screen; weekly limits and quiet hours still apply.
          </li>
        </ul>
      ) : null}
    </div>
  );
}
