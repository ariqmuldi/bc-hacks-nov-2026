"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Field, FormMessage, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { MESSAGE_MAX_LENGTH } from "@/lib/domain/message-text";
import type { Digest } from "@/lib/services/assistant";
import { generateCopy, rewriteDigest } from "../actions";

type GoalOption = { key: string; label: string };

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
          <p className="mt-0.5 text-[13px] text-muted">
            {digest.source === "ai" ? "Written by AI from your numbers below." : "Built from your numbers by fixed rules."}
          </p>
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
export function Copywriter({ goals, aiOn }: { goals: GoalOption[]; aiOn: boolean }) {
  const [state, action] = useActionState(generateCopy, null);
  const result = state?.result;
  return (
    <div className="flex flex-col gap-5">
      <form action={action} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
        <Field label="What do you want to do?" htmlFor="goal">
          <Select id="goal" name="goal" defaultValue={goals[0]?.key}>
            {goals.map((goal) => (
              <option key={goal.key} value={goal.key}>
                {goal.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Anything to mention?"
          htmlFor="details"
          hint={aiOn ? "An offer, a new item, a date. Leave blank for a general message." : "Used for announcements. Other goals use proven templates."}
        >
          <Textarea id="details" name="details" rows={1} maxLength={600} className="min-h-10" placeholder="Gingerbread latte is back until Dec 24" />
        </Field>
        <SubmitButton pendingLabel="Writing…">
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
              <p className="min-w-0 flex-1 basis-64 text-[15px] text-ink">{variant}</p>
              <Badge tone={variant.length > MESSAGE_MAX_LENGTH ? "warn" : "neutral"}>
                {variant.length}/{MESSAGE_MAX_LENGTH}
              </Badge>
              <Link
                href={`/dashboard/campaigns/new?segment=${result.segment}&body=${encodeURIComponent(variant)}`}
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
