"use client";

import { CalendarClock, Clock, Gift, MapPin, Repeat, Send, ShieldCheck, Users, Zap } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import type { ReactNode } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { OFFER_KINDS, SEGMENTS } from "@/lib/db/json-types";
import type { OfferKind, Segment } from "@/lib/db/json-types";
import { SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import type { MessageVars } from "@/lib/domain/message-text";
import type { DraftSpot, LatLng } from "@/lib/domain/nearby-spots";
import { EVENT_OPTIONS, PROMOTION_EVENTS, WEEKDAY_LABELS } from "@/lib/domain/promotion-triggers";
import type { PromotionEvent } from "@/lib/domain/promotion-triggers";
import { formatClock } from "@/lib/time";
import { createPromotionAction } from "../actions";
import { MessageFields, OfferFields } from "./campaign-fields";
import type { FieldErrors } from "./campaign-fields";
import { NearbySpotPicker } from "./nearby-spot-picker";

export type AudienceNumbers = { total: number; optedOut: number; overCap: number; blocked: number; reachable: number };

type Props = {
  businessName: string;
  vars: MessageVars;
  estimates: Record<Segment, AudienceNumbers>;
  defaults: { segment: Segment; body: string; holdoutPercent: number };
  capPerWeek: number;
  timeZoneLabel: string;
  /** Earliest value for the schedule field, as local "YYYY-MM-DDTHH:mm" in the business's time zone. */
  minSchedule: string;
  /** "Now" in the business's time zone, as a datetime-local value. */
  nowLocal: string;
  /** The business's own pin, where the nearby map opens. Null when it has none. */
  shop: LatLng | null;
};

type When = "once" | "weekly" | "event" | "nearby" | "perk";
type NearbyHours = "any" | "window";
type Mode = "now" | "schedule" | "draft";

const WHEN: Array<{ key: When; label: string; help: string; icon: ReactNode }> = [
  { key: "once", label: "Once", help: "Now or at a set time", icon: <Send aria-hidden="true" /> },
  { key: "weekly", label: "Every week", help: "Days and hours you pick", icon: <Repeat aria-hidden="true" /> },
  { key: "event", label: "When something happens", help: "Birthday, close to a reward…", icon: <Zap aria-hidden="true" /> },
  { key: "nearby", label: "Near a spot", help: "Places you pick on a map", icon: <MapPin aria-hidden="true" /> },
  { key: "perk", label: "Perk for everyone", help: "At the tap, no message", icon: <Gift aria-hidden="true" /> },
];

const MODES: Array<{ key: Mode; label: string }> = [
  { key: "now", label: "Send now" },
  { key: "schedule", label: "Schedule" },
  { key: "draft", label: "Save as draft" },
];

const AUDIENCE: Segment[] = SEGMENTS.filter((segment) => segment !== "removed");

const PERK_HELP: Record<OfferKind, string> = {
  double_stamps: "Applied automatically at the tap.",
  bonus_stamps: "Applied automatically at the tap.",
  free_item: "Staff hand it over.",
  percent_off: "Staff take it off at the till.",
  bogo: "Staff hand over the second item.",
};
const PERK_LABELS: Record<OfferKind, string> = {
  double_stamps: "Double stamps",
  bonus_stamps: "Bonus stamps",
  free_item: "Free item",
  percent_off: "Percent off",
  bogo: "Buy one, get one",
};

const hourLabel = (hour: number) => formatClock(`${String(hour % 24).padStart(2, "0")}:00`);

/** Add a promotion: pick when it happens, who it reaches, and what it says or gives. */
export function PromotionBuilder(props: Props) {
  const { businessName, vars, estimates, defaults, capPerWeek, timeZoneLabel, minSchedule, nowLocal, shop } = props;
  const [state, action] = useActionState(createPromotionAction, null);
  const [when, setWhen] = useState<When>("once");
  const [mode, setMode] = useState<Mode>("now");
  const [segment, setSegment] = useState<Segment>(defaults.segment);
  const [holdout, setHoldout] = useState(defaults.holdoutPercent);
  const [event, setEvent] = useState<PromotionEvent>("stamps_from_reward");
  const [perkKind, setPerkKind] = useState<OfferKind>("double_stamps");
  // Kept here rather than in the sections that show them, so switching "When" away and back keeps them.
  const [nearbyHours, setNearbyHours] = useState<NearbyHours>("any");
  const [spots, setSpots] = useState<DraftSpot[]>([]);
  const [weeklyHours, setWeeklyHours] = useState<WeeklyHours>({ weekdays: [2, 4], startHour: 14, endHour: 16 });
  const [nearbyWindow, setNearbyWindow] = useState<WeeklyHours>({ weekdays: [1, 2, 3, 4, 5], startHour: 11, endHour: 14 });
  const errors = state?.fields;
  const sendsMessage = when !== "perk";
  const estimate = estimates[segment];
  const heldBack = Math.round((estimate.reachable * Math.max(0, Math.min(50, holdout))) / 100);
  const willReceive = Math.max(0, estimate.reachable - heldBack);
  const eventOption = EVENT_OPTIONS[event];

  const submitLabel =
    when === "perk"
      ? "Start perk"
      : when === "once"
        ? mode === "now"
          ? `Send to ${willReceive.toLocaleString("en-CA")} ${willReceive === 1 ? "person" : "people"}`
          : mode === "schedule"
            ? "Schedule"
            : "Save draft"
        : "Start promotion";

  return (
    // React resets a form after its action returns. Every success here navigates away, so a reset
    // only ever follows an error, where it would wipe the days and hours and flip controlled
    // radios back to their first value while the page still shows the old choice.
    <form action={action} onReset={(event) => event.preventDefault()} className="flex flex-col gap-4">
      <input type="hidden" name="when" value={when} />
      {state && !state.ok ? <FormMessage tone="error">{state.message}</FormMessage> : null}

      <Card>
        <CardHeader title="When does it happen?" />
        <CardBody>
          <fieldset className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            <legend className="sr-only">When it happens</legend>
            {WHEN.map((item) => {
              const selected = item.key === when;
              return (
                <label
                  key={item.key}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-2xl border p-3",
                    selected ? "border-brand bg-brand-soft" : "border-line hover:bg-canvas",
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-ink [&>svg]:size-4">
                    <input
                      type="radio"
                      name="whenChoice"
                      value={item.key}
                      checked={selected}
                      onChange={() => setWhen(item.key)}
                      className="accent-ink"
                    />
                    {item.icon}
                    {item.label}
                  </span>
                  <span className="text-[13px] text-muted">{item.help}</span>
                </label>
              );
            })}
          </fieldset>
        </CardBody>
      </Card>

      {when === "once" ? (
        <Card>
          <CardHeader title="Send it" />
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="When to send">
              {MODES.map((item) => (
                <label
                  key={item.key}
                  className={cn(
                    "flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm pointer-coarse:min-h-11",
                    mode === item.key ? "border-brand bg-brand-soft font-medium text-ink" : "border-line text-ink-2 hover:bg-canvas",
                  )}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={item.key}
                    checked={mode === item.key}
                    onChange={() => setMode(item.key)}
                    className="accent-ink"
                  />
                  {item.label}
                </label>
              ))}
            </div>
            {mode === "schedule" ? (
              <Field label="Send at" htmlFor="scheduledFor" error={errors?.scheduledFor} hint={`${timeZoneLabel}.`} className="max-w-xs">
                <Input id="scheduledFor" name="scheduledFor" type="datetime-local" min={minSchedule} required />
              </Field>
            ) : (
              <input type="hidden" name="scheduledFor" value="" />
            )}
          </CardBody>
        </Card>
      ) : null}

      {when === "weekly" ? (
        <Card>
          <CardHeader title="Which days and hours" description={timeZoneLabel} />
          <CardBody>
            <WeeklyHoursFields errors={errors} value={weeklyHours} onChange={setWeeklyHours} />
          </CardBody>
        </Card>
      ) : null}

      {when === "nearby" ? (
        <>
          <Card>
            <CardHeader title="Where" description="Up to 5 circles anywhere on the map, each reaching 100 m to 1 km from its centre." />
            <CardBody>
              <NearbySpotPicker shop={shop} spots={spots} setSpots={setSpots} error={errors?.spots} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="When it counts" description={timeZoneLabel} />
            <CardBody className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="When it counts">
                {(
                  [
                    { key: "any", label: "Any time" },
                    { key: "window", label: "Only on certain days and hours" },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className={cn(
                      "flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm pointer-coarse:min-h-11",
                      nearbyHours === item.key ? "border-brand bg-brand-soft font-medium text-ink" : "border-line text-ink-2 hover:bg-canvas",
                    )}
                  >
                    <input
                      type="radio"
                      name="nearbyHours"
                      value={item.key}
                      checked={nearbyHours === item.key}
                      onChange={() => setNearbyHours(item.key)}
                      className="accent-ink"
                    />
                    {item.label}
                  </label>
                ))}
              </div>
              {nearbyHours === "window" ? (
                <WeeklyHoursFields errors={errors} value={nearbyWindow} onChange={setNearbyWindow} />
              ) : null}
              <p className="flex items-start gap-2 rounded-xl bg-canvas px-3 py-2.5 text-[13px] text-ink-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden="true" />
                <span>
                  Only members who already have your card, take promotions, and turned on nearby alerts in the Loop iPhone
                  app can get it. Each person gets it at most once a day, never during quiet hours, and it counts toward the
                  weekly limit. Their phone notices when they walk in; Loop never learns where anyone is.
                </span>
              </p>
            </CardBody>
          </Card>
        </>
      ) : null}

      {when === "event" ? (
        <Card>
          <CardHeader title="What sets it off" />
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-4">
              <Field label="When" htmlFor="event" error={errors?.event} className="min-w-64 flex-1">
                <Select
                  id="event"
                  name="event"
                  value={event}
                  onChange={(change) => setEvent(PROMOTION_EVENTS.find((item) => item === change.target.value) ?? "stamps_from_reward")}
                >
                  {PROMOTION_EVENTS.map((item) => (
                    <option key={item} value={item}>
                      {EVENT_OPTIONS[item].label}
                    </option>
                  ))}
                </Select>
              </Field>
              {eventOption.param ? (
                <Field
                  key={eventOption.param.name}
                  label={eventOption.param.label}
                  htmlFor={eventOption.param.name}
                  error={errors?.[eventOption.param.name]}
                  hint={`${eventOption.param.min}–${eventOption.param.max}`}
                  className="w-44"
                >
                  <Input
                    id={eventOption.param.name}
                    name={eventOption.param.name}
                    type="number"
                    min={eventOption.param.min}
                    max={eventOption.param.max}
                    defaultValue={eventOption.param.defaultValue}
                  />
                </Field>
              ) : null}
            </div>
            <p className="flex items-start gap-2 text-[13px] text-muted">
              <Users className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {eventOption.reaches}
            </p>
          </CardBody>
        </Card>
      ) : null}

      {when === "once" || when === "weekly" || when === "nearby" ? (
        <Card>
          <CardHeader title="Who gets it" />
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-4">
              <Field label="Audience" htmlFor="segment" error={errors?.segment} className="min-w-64 flex-1">
                <Select id="segment" name="segment" value={segment} onChange={(change) => setSegment(AUDIENCE.find((item) => item === change.target.value) ?? "all")}>
                  {AUDIENCE.map((item) => (
                    <option key={item} value={item}>
                      {SEGMENT_LABELS[item]} ({estimates[item].total})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <p
              className="text-[13px] text-ink-2"
              role="status"
              title={`${estimate.total} in the group, minus ${estimate.optedOut} who turned promotions off, ${estimate.overCap} already at ${capPerWeek} this week${estimate.blocked > 0 ? `, ${estimate.blocked} blocked` : ""} and ${heldBack} held out.`}
            >
              <span className="font-semibold text-ink">{willReceive.toLocaleString("en-CA")}</span>{" "}
              {when === "nearby" ? "could get it, if they walk by with nearby alerts on" : "will get it"}
            </p>
          </CardBody>
        </Card>
      ) : (
        <input type="hidden" name="segment" value="all" />
      )}

      {sendsMessage ? (
        <Card>
          <CardHeader title="What it says" />
          <CardBody>
            <MessageFields
              businessName={businessName}
              vars={vars}
              defaults={{ bodyA: defaults.body, bodyB: "", testEnabled: false, shareB: 50 }}
              showShare={false}
              errors={errors}
              leading={
                <Field label="Name (only you see this)" htmlFor="name" className="max-w-md" error={errors?.name}>
                  <Input id="name" name="name" maxLength={60} placeholder="Gingerbread latte is back" />
                </Field>
              }
            >
              <OfferFields defaults={null} errors={errors} />
              <Field
                label="Holdout group (%)"
                htmlFor="holdoutPercent"
                error={errors?.holdoutPercent}
                hint="Gets nothing, to measure results."
                className="max-w-sm"
              >
                <Input
                  id="holdoutPercent"
                  name="holdoutPercent"
                  type="number"
                  min={0}
                  max={50}
                  value={holdout}
                  onChange={(change) => setHoldout(Number(change.target.value) || 0)}
                />
              </Field>
            </MessageFields>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title="The perk" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="What it gives" htmlFor="perk-kind" error={errors?.kind} hint={PERK_HELP[perkKind]} className="sm:col-span-2">
              <Select id="perk-kind" name="kind" value={perkKind} onChange={(change) => setPerkKind(OFFER_KINDS.find((item) => item === change.target.value) ?? "double_stamps")}>
                {OFFER_KINDS.map((item) => (
                  <option key={item} value={item}>
                    {PERK_LABELS[item]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Title" htmlFor="perk-title" error={errors?.title} hint="Like “Double stamps week”">
              <Input id="perk-title" name="title" required maxLength={40} />
            </Field>
            {perkKind === "bonus_stamps" || perkKind === "percent_off" ? (
              <Field label={perkKind === "bonus_stamps" ? "Bonus stamps (1 to 5)" : "Percent off (5 to 90)"} htmlFor="perk-value" error={errors?.value}>
                <Input key={perkKind} id="perk-value" name="value" inputMode="numeric" required defaultValue={perkKind === "percent_off" ? "10" : "1"} />
              </Field>
            ) : (
              <input type="hidden" name="value" value="0" />
            )}
            <Field label="What customers see" htmlFor="perk-description" error={errors?.description} hint="Shown on their card." className="sm:col-span-2">
              <Input id="perk-description" name="description" required maxLength={140} placeholder="Earn 2 stamps on every visit this week." />
            </Field>
            <Field label="Starts" htmlFor="perk-starts" error={errors?.startsAt} hint={`${timeZoneLabel}.`}>
              <Input id="perk-starts" name="startsAt" type="datetime-local" defaultValue={nowLocal} />
            </Field>
            <Field label="Ends" htmlFor="perk-ends" error={errors?.endsAt} hint="Empty means no end.">
              <Input id="perk-ends" name="endsAt" type="datetime-local" />
            </Field>
            <Field label="Uses per customer" htmlFor="perk-limit" error={errors?.limitPerCard}>
              <Input id="perk-limit" name="limitPerCard" inputMode="numeric" required defaultValue="1" />
            </Field>
            <p className="self-end text-[13px] text-muted sm:col-span-2">Customers aren&apos;t notified.</p>
          </CardBody>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant={when === "once" && mode === "now" ? "brand" : "primary"} size="lg" pendingLabel="Working…">
          {when === "once" && mode === "schedule" ? (
            <Clock aria-hidden="true" />
          ) : when === "weekly" ? (
            <CalendarClock aria-hidden="true" />
          ) : when === "nearby" ? (
            <MapPin aria-hidden="true" />
          ) : null}
          {submitLabel}
        </SubmitButton>
        <Link href="/dashboard/promotions" className="text-sm font-medium text-ink-2 hover:underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}

type WeeklyHours = { weekdays: number[]; startHour: number; endHour: number };

type WeeklyHoursProps = {
  errors: FieldErrors;
  value: WeeklyHours;
  onChange: (next: WeeklyHours) => void;
};

/** Days and whole hours, as the `weekdays`, `startHour` and `endHour` fields every weekly picker shares. */
function WeeklyHoursFields({ errors, value, onChange }: WeeklyHoursProps) {
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-[13px] font-medium text-ink-2">Days</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAY_LABELS.map((label, day) => (
            <label key={label} className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-4 py-2 text-sm text-ink hover:bg-canvas has-checked:border-brand has-checked:bg-brand-soft">
              <input
                type="checkbox"
                name="weekdays"
                value={day}
                checked={value.weekdays.includes(day)}
                onChange={(change) =>
                  onChange({
                    ...value,
                    weekdays: change.target.checked
                      ? [...value.weekdays, day].sort((a, b) => a - b)
                      : value.weekdays.filter((item) => item !== day),
                  })
                }
                className="accent-ink"
              />
              {label}
            </label>
          ))}
        </div>
        {errors?.weekdays ? (
          <p role="alert" className="text-[13px] text-bad">
            {errors.weekdays}
          </p>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap gap-4">
        <Field label="From" htmlFor="startHour" error={errors?.startHour} className="w-40">
          <Select
            id="startHour"
            name="startHour"
            value={String(value.startHour)}
            onChange={(change) => onChange({ ...value, startHour: Number(change.target.value) })}
          >
            {Array.from({ length: 24 }, (_, hour) => (
              <option key={hour} value={hour}>
                {hourLabel(hour)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Until" htmlFor="endHour" error={errors?.endHour} className="w-40">
          <Select
            id="endHour"
            name="endHour"
            value={String(value.endHour)}
            onChange={(change) => onChange({ ...value, endHour: Number(change.target.value) })}
          >
            {Array.from({ length: 24 }, (_, index) => index + 1).map((hour) => (
              <option key={hour} value={hour}>
                {hour === 24 ? "Midnight" : hourLabel(hour)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </div>
  );
}
