"use client";

import { Clock, Send, Users } from "lucide-react";
import { useActionState, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { SEGMENTS } from "@/lib/db/json-types";
import type { Segment } from "@/lib/db/json-types";
import { SEGMENT_DESCRIPTIONS, SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import type { MessageVars } from "@/lib/domain/message-text";
import { createBroadcastAction } from "../../actions";
import { MessageFields, OfferFields } from "../../_components/campaign-fields";

export type AudienceNumbers = { total: number; optedOut: number; overCap: number; blocked: number; reachable: number };

type Props = {
  businessName: string;
  vars: MessageVars;
  estimates: Record<Segment, AudienceNumbers>;
  defaults: { segment: Segment; body: string; holdoutPercent: number };
  capPerWeek: number;
  quietHours: string;
  timeZoneLabel: string;
  /** Earliest value for the schedule field, as local "YYYY-MM-DDTHH:mm" in the business's time zone. */
  minSchedule: string;
};

type Mode = "now" | "schedule" | "draft";

const MODES: Array<{ key: Mode; label: string; help: string }> = [
  { key: "now", label: "Send now", help: "Goes out right away, or when quiet hours end." },
  { key: "schedule", label: "Schedule", help: "Pick a day and time." },
  { key: "draft", label: "Save as draft", help: "Nothing is sent until you send it." },
];

const AUDIENCE: Segment[] = SEGMENTS.filter((segment) => segment !== "removed");

/** The broadcast composer: audience, wording, optional offer, holdout, and when to send (AUTO-14). */
export function Composer({ businessName, vars, estimates, defaults, capPerWeek, quietHours, timeZoneLabel, minSchedule }: Props) {
  const [state, action] = useActionState(createBroadcastAction, null);
  const [segment, setSegment] = useState<Segment>(defaults.segment);
  const [holdout, setHoldout] = useState(defaults.holdoutPercent);
  const [mode, setMode] = useState<Mode>("now");
  const estimate = estimates[segment];
  const heldBack = Math.round((estimate.reachable * Math.max(0, Math.min(50, holdout))) / 100);
  const willReceive = Math.max(0, estimate.reachable - heldBack);

  return (
    <form action={action} className="flex flex-col gap-4">
      {state && !state.ok ? <FormMessage tone="error">{state.message}</FormMessage> : null}

      <Card>
        <CardHeader title="1. Who gets it" description="Pick one group. Counts are as of right now." />
        <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            <Field label="Audience" htmlFor="segment" hint={`${SEGMENT_DESCRIPTIONS[segment]}.`} error={state?.fields?.segment}>
              <Select
                id="segment"
                name="segment"
                value={segment}
                onChange={(event) => setSegment(AUDIENCE.find((item) => item === event.target.value) ?? "all")}
              >
                {AUDIENCE.map((item) => (
                  <option key={item} value={item}>
                    {SEGMENT_LABELS[item]} ({estimates[item].total})
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Holdout group (%)"
              htmlFor="holdoutPercent"
              error={state?.fields?.holdoutPercent}
              hint="A random share gets nothing, so you can see how many would have come in anyway. 0 turns measuring off."
              className="max-w-xs"
            >
              <Input
                id="holdoutPercent"
                name="holdoutPercent"
                type="number"
                min={0}
                max={50}
                value={holdout}
                onChange={(event) => setHoldout(Number(event.target.value) || 0)}
              />
            </Field>
          </div>

          <div className="rounded-xl bg-canvas p-4" role="status">
            <p className="flex items-center gap-2 text-[13px] text-muted">
              <Users className="size-4" aria-hidden="true" />
              Estimated audience
            </p>
            <p className="mt-1 text-3xl font-semibold tracking-tight text-ink">{willReceive.toLocaleString("en-CA")}</p>
            <p className="text-[13px] text-ink-2">
              {willReceive === 1 ? "person gets" : "people get"} this message if it goes out now.
            </p>
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px]">
              <dt className="text-muted">In this group</dt>
              <dd className="text-right tabular-nums text-ink">{estimate.total.toLocaleString("en-CA")}</dd>
              <dt className="text-muted">Turned promotions off</dt>
              <dd className="text-right tabular-nums text-ink">−{estimate.optedOut.toLocaleString("en-CA")}</dd>
              <dt className="text-muted">Already at {capPerWeek} messages this week</dt>
              <dd className="text-right tabular-nums text-ink">−{estimate.overCap.toLocaleString("en-CA")}</dd>
              {estimate.blocked > 0 ? (
                <>
                  <dt className="text-muted">Blocked cards</dt>
                  <dd className="text-right tabular-nums text-ink">−{estimate.blocked.toLocaleString("en-CA")}</dd>
                </>
              ) : null}
              <dt className="text-muted">Held out to measure lift</dt>
              <dd className="text-right tabular-nums text-ink">−{heldBack.toLocaleString("en-CA")}</dd>
            </dl>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="2. What it says"
          description="Short and specific works best. It shows on the lock screen and stays in the offer area of the card."
        />
        <CardBody className="flex flex-col gap-6">
          <Field label="Name (only you see this)" htmlFor="name" className="max-w-md" error={state?.fields?.name}>
            <Input id="name" name="name" maxLength={60} placeholder="Winter menu launch" />
          </Field>
          <MessageFields
            businessName={businessName}
            vars={vars}
            defaults={{ bodyA: defaults.body, bodyB: "", testEnabled: false, shareB: 50 }}
            showShare={false}
            errors={state?.fields}
          />
          <OfferFields defaults={null} errors={state?.fields} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="3. When"
          description={`Quiet hours are ${quietHours} (${timeZoneLabel}). Messages never arrive during them; they wait until morning.`}
        />
        <CardBody className="flex flex-col gap-4">
          <fieldset className="grid gap-2 sm:grid-cols-3">
            <legend className="sr-only">When to send</legend>
            {MODES.map((item) => (
              <label
                key={item.key}
                className={cn(
                  "flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3",
                  mode === item.key ? "border-ink bg-canvas" : "border-line hover:bg-canvas",
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="radio"
                    name="mode"
                    value={item.key}
                    checked={mode === item.key}
                    onChange={() => setMode(item.key)}
                    className="accent-ink"
                  />
                  {item.label}
                </span>
                <span className="pl-6 text-[13px] text-muted">{item.help}</span>
              </label>
            ))}
          </fieldset>
          {mode === "schedule" ? (
            <Field
              label="Send at"
              htmlFor="scheduledFor"
              error={state?.fields?.scheduledFor}
              hint={`In your business's time zone (${timeZoneLabel}).`}
              className="max-w-xs"
            >
              <Input id="scheduledFor" name="scheduledFor" type="datetime-local" min={minSchedule} required />
            </Field>
          ) : (
            <input type="hidden" name="scheduledFor" value="" />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton variant={mode === "now" ? "brand" : "primary"} size="lg" pendingLabel="Working…">
              {mode === "now" ? <Send aria-hidden="true" /> : mode === "schedule" ? <Clock aria-hidden="true" /> : null}
              {mode === "now"
                ? `Send to ${willReceive.toLocaleString("en-CA")} ${willReceive === 1 ? "person" : "people"}`
                : mode === "schedule"
                  ? "Schedule broadcast"
                  : "Save draft"}
            </SubmitButton>
            <p className="max-w-md text-[13px] text-muted">
              Each customer gets this at most once. It counts toward their {capPerWeek}-per-week limit.
            </p>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
