"use client";

import { LocateFixed } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { WalletCard } from "@/components/wallet-card";
import { CATEGORIES } from "@/lib/db/json-types";
import type { Category } from "@/lib/db/json-types";
import { CATEGORY_INFO, defaultDesign, defaultRewardLine } from "@/lib/domain/defaults";
import { createBusinessAction } from "../actions";

/** First onboarding step. Picking a category fills in a program template the owner can tweak. */
export function CreateBusinessForm() {
  const [state, action] = useActionState(createBusinessAction, null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("coffee");
  const template = CATEGORY_INFO[category].program;
  const [stampsRequired, setStampsRequired] = useState(template.stampsRequired);
  const [rewardTitle, setRewardTitle] = useState(template.rewardTitle);
  const [rewardValue, setRewardValue] = useState((template.rewardValueCents / 100).toFixed(2));
  const [avgOrderValue, setAvgOrderValue] = useState((template.avgOrderValueCents / 100).toFixed(2));
  const [coordinates, setCoordinates] = useState<{ latitude: string; longitude: string }>({ latitude: "", longitude: "" });
  const [locating, setLocating] = useState<"idle" | "working" | "failed">("idle");

  const chooseCategory = (next: Category) => {
    setCategory(next);
    const program = CATEGORY_INFO[next].program;
    setStampsRequired(program.stampsRequired);
    setRewardTitle(program.rewardTitle);
    setRewardValue((program.rewardValueCents / 100).toFixed(2));
    setAvgOrderValue((program.avgOrderValueCents / 100).toFixed(2));
  };

  const locate = () => {
    if (!("geolocation" in navigator)) {
      setLocating("failed");
      return;
    }
    setLocating("working");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({
          latitude: position.coords.latitude.toFixed(5),
          longitude: position.coords.longitude.toFixed(5),
        });
        setLocating("idle");
      },
      () => setLocating("failed"),
      { timeout: 8000 },
    );
  };

  const displayName = name.trim() || "Your business";
  const stamps = Number.isFinite(stampsRequired) ? Math.max(2, Math.min(20, stampsRequired)) : 10;
  const design = {
    ...defaultDesign(displayName, category),
    rewardLine: defaultRewardLine(stamps, rewardTitle || template.rewardTitle),
  };

  return (
    <form action={action} className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-6">
        {state?.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-[15px] font-semibold">Your business</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name" htmlFor="name" error={state?.fields?.name}>
              <Input
                id="name"
                name="name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="The Library Café"
              />
            </Field>
            <Field label="What kind of place is it?" htmlFor="category">
              <Select
                id="category"
                name="category"
                value={category}
                onChange={(event) => chooseCategory(event.target.value as Category)}
              >
                {CATEGORIES.map((key) => (
                  <option key={key} value={key}>
                    {CATEGORY_INFO[key].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Street address" htmlFor="address">
              <Input id="address" name="address" autoComplete="street-address" placeholder="3297 University Way" />
            </Field>
            <Field label="City" htmlFor="city">
              <Input id="city" name="city" autoComplete="address-level2" placeholder="Kelowna, BC" />
            </Field>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Latitude" htmlFor="latitude" error={state?.fields?.latitude} className="w-36">
              <Input
                id="latitude"
                name="latitude"
                inputMode="decimal"
                value={coordinates.latitude}
                onChange={(event) => setCoordinates((current) => ({ ...current, latitude: event.target.value }))}
                placeholder="49.94040"
              />
            </Field>
            <Field label="Longitude" htmlFor="longitude" error={state?.fields?.longitude} className="w-36">
              <Input
                id="longitude"
                name="longitude"
                inputMode="decimal"
                value={coordinates.longitude}
                onChange={(event) => setCoordinates((current) => ({ ...current, longitude: event.target.value }))}
                placeholder="-119.39530"
              />
            </Field>
            <Button variant="secondary" onClick={locate} disabled={locating === "working"}>
              <LocateFixed aria-hidden="true" />
              {locating === "working" ? "Finding you…" : "Use where I am now"}
            </Button>
          </div>
          <p className="text-[13px] text-muted">
            {locating === "failed"
              ? "We couldn't read your location. You can type the coordinates or add them later in Settings."
              : "Optional. The location puts you on the map in the Loop app, so customers nearby can find you."}
          </p>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-[15px] font-semibold">Your stamp card</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Stamps for a reward"
              htmlFor="stampsRequired"
              error={state?.fields?.stampsRequired}
              hint="One stamp per visit. New members start with 1."
            >
              <Input
                id="stampsRequired"
                name="stampsRequired"
                type="number"
                min={2}
                max={20}
                required
                value={stampsRequired}
                onChange={(event) => setStampsRequired(Number(event.target.value))}
              />
            </Field>
            <Field label="The reward" htmlFor="rewardTitle" error={state?.fields?.rewardTitle}>
              <Input
                id="rewardTitle"
                name="rewardTitle"
                required
                value={rewardTitle}
                onChange={(event) => setRewardTitle(event.target.value)}
              />
            </Field>
            <Field label="What the reward is worth ($)" htmlFor="rewardValue" hint="Shown to customers as money saved.">
              <Input
                id="rewardValue"
                name="rewardValue"
                inputMode="decimal"
                required
                value={rewardValue}
                onChange={(event) => setRewardValue(event.target.value)}
              />
            </Field>
            <Field
              label="Typical order ($)"
              htmlFor="avgOrderValue"
              error={state?.fields?.avgOrderValue}
              hint="Used to estimate revenue until staff enter amounts."
            >
              <Input
                id="avgOrderValue"
                name="avgOrderValue"
                inputMode="decimal"
                required
                value={avgOrderValue}
                onChange={(event) => setAvgOrderValue(event.target.value)}
              />
            </Field>
          </div>
        </fieldset>

        <div>
          <SubmitButton variant="brand" size="lg" pendingLabel="Setting things up…">
            Create my card
          </SubmitButton>
        </div>
      </div>

      <aside className="lg:sticky lg:top-8">
        <p className="mb-3 text-[13px] font-medium text-muted">Your card, so far</p>
        <WalletCard
          design={design}
          businessName={displayName}
          stamps={1}
          stampsRequired={stamps}
          rewardTitle={rewardTitle || template.rewardTitle}
          message={`Welcome to ${displayName}! 1/${stamps}.`}
        />
        <p className="mt-3 text-[13px] text-muted">You can change the colors, logo and wording in the next step.</p>
      </aside>
    </form>
  );
}
