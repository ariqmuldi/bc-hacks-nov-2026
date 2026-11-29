"use client";

import { useState } from "react";
import { LockScreenPreview, PhoneFrame } from "@/components/phone";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { OFFER_KINDS } from "@/lib/db/json-types";
import type { OfferKind, OfferTemplate } from "@/lib/db/json-types";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import { MESSAGE_HARD_LIMIT, MESSAGE_MAX_LENGTH, PLACEHOLDERS, renderTemplate } from "@/lib/domain/message-text";
import type { MessageVars } from "@/lib/domain/message-text";

export type FieldErrors = Record<string, string> | undefined;

type MessageFieldsProps = {
  businessName: string;
  /** Sample values used to fill placeholders in the preview. */
  vars: MessageVars;
  defaults: { bodyA: string; bodyB: string; testEnabled: boolean; shareB: number };
  /** Automations let the owner set how many people get version B; broadcasts split evenly. */
  showShare: boolean;
  errors: FieldErrors;
};

function Counter({ length }: { length: number }) {
  const tooLong = length > MESSAGE_MAX_LENGTH;
  return (
    <span className={tooLong ? "text-warn" : undefined}>
      {length}/{MESSAGE_MAX_LENGTH} characters.
      {tooLong ? " This will be cut off on the lock screen. Put the important part first." : ""}
    </span>
  );
}

/** Message wording with a live lock-screen preview, a length warning and an optional A/B wording (AUTO-15, AUTO-16). */
export function MessageFields({ businessName, vars, defaults, showShare, errors }: MessageFieldsProps) {
  const [bodyA, setBodyA] = useState(defaults.bodyA);
  const [bodyB, setBodyB] = useState(defaults.bodyB);
  const [testing, setTesting] = useState(defaults.testEnabled);
  const [previewing, setPreviewing] = useState<"a" | "b">("a");
  const shown = testing && previewing === "b" ? bodyB : bodyA;
  const preview = renderTemplate(shown, vars) || "Your message will appear here.";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
      <div className="flex flex-col gap-4">
        <Field label={testing ? "Message, version A" : "Message"} htmlFor="bodyA" error={errors?.bodyA} hint={<Counter length={bodyA.length} />}>
          <Textarea
            id="bodyA"
            name="bodyA"
            required
            minLength={5}
            maxLength={MESSAGE_HARD_LIMIT}
            value={bodyA}
            onChange={(event) => setBodyA(event.target.value)}
            onFocus={() => setPreviewing("a")}
            placeholder="We miss you! Double stamps on your next visit this week."
          />
        </Field>

        <Checkbox
          id="testEnabled"
          name="testEnabled"
          checked={testing}
          onChange={(event) => {
            setTesting(event.target.checked);
            setPreviewing(event.target.checked ? "b" : "a");
          }}
          label="Test a second wording"
          description="Each customer always gets the same version. Results show which one brings more people back."
        />

        {testing ? (
          <>
            <Field label="Message, version B" htmlFor="bodyB" error={errors?.bodyB} hint={<Counter length={bodyB.length} />}>
              <Textarea
                id="bodyB"
                name="bodyB"
                minLength={5}
                maxLength={MESSAGE_HARD_LIMIT}
                value={bodyB}
                onChange={(event) => setBodyB(event.target.value)}
                onFocus={() => setPreviewing("b")}
                placeholder="It's been a minute. Come back this week for double stamps."
              />
            </Field>
            {showShare ? (
              <Field
                label="Share of people who get version B"
                htmlFor="shareB"
                error={errors?.shareB}
                hint="Percent, 0 to 100. Use 50 for an even test, 100 once B has won."
                className="max-w-xs"
              >
                <Input id="shareB" name="shareB" type="number" min={0} max={100} defaultValue={defaults.shareB} />
              </Field>
            ) : null}
          </>
        ) : (
          <input type="hidden" name="bodyB" value={bodyB} />
        )}

        <details className="rounded-xl border border-line px-3 py-2 text-[13px] text-muted">
          <summary className="cursor-pointer text-ink-2">Personalize with placeholders</summary>
          <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {PLACEHOLDERS.map((placeholder) => (
              <li key={placeholder.token}>
                <code className="rounded bg-sunken px-1 font-mono text-[12px] text-ink">{placeholder.token}</code>{" "}
                {placeholder.meaning}
              </li>
            ))}
          </ul>
        </details>
      </div>

      <div className="flex flex-col items-center gap-2">
        <PhoneFrame className="max-w-[220px]">
          <LockScreenPreview key={previewing} title={businessName} body={preview} />
        </PhoneFrame>
        {testing ? (
          <div className="flex gap-1 rounded-lg bg-sunken p-0.5 text-[13px]" role="group" aria-label="Version to preview">
            {(["a", "b"] as const).map((version) => (
              <button
                key={version}
                type="button"
                aria-pressed={previewing === version}
                onClick={() => setPreviewing(version)}
                className={cn(
                  "h-7 rounded-md px-3",
                  previewing === version ? "bg-surface font-medium text-ink shadow-card" : "text-muted",
                )}
              >
                Version {version.toUpperCase()}
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-center text-xs text-muted">Preview with sample values. Wallet shows your business name as the title.</p>
      </div>
    </div>
  );
}

const OFFER_HELP: Record<OfferKind, string> = {
  double_stamps: "Their next visit earns twice the stamps. Applied automatically at the tap.",
  bonus_stamps: "Extra stamps on their next visit. Applied automatically at the tap.",
  free_item: "Shown to staff at the next tap, who hand over the item.",
  percent_off: "Shown to staff at the next tap, who apply the discount.",
  bogo: "Shown to staff at the next tap, who hand over the second item.",
};

type OfferFieldsProps = { defaults: OfferTemplate | null; errors: FieldErrors };

/** Optional offer that rides along with the message and applies at the customer's next tap (AUTO-10). */
export function OfferFields({ defaults, errors }: OfferFieldsProps) {
  const [enabled, setEnabled] = useState(defaults !== null);
  const [kind, setKind] = useState<OfferKind>(defaults?.kind ?? "double_stamps");
  const needsValue = kind === "bonus_stamps" || kind === "percent_off";

  return (
    <div className="flex flex-col gap-4">
      <Checkbox
        id="offerEnabled"
        name="offerEnabled"
        checked={enabled}
        onChange={(event) => setEnabled(event.target.checked)}
        label="Attach an offer"
        description="Each recipient gets it on their card. It's used once, at their next tap."
      />
      {enabled ? (
        <div className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
          <Field label="Type" htmlFor="offerKind" hint={OFFER_HELP[kind]} error={errors?.["offer.kind"]}>
            <Select
              id="offerKind"
              name="offerKind"
              value={kind}
              onChange={(event) => setKind(OFFER_KINDS.find((item) => item === event.target.value) ?? "double_stamps")}
            >
              {OFFER_KINDS.map((item) => (
                <option key={item} value={item}>
                  {OFFER_KIND_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name customers see" htmlFor="offerTitle" error={errors?.["offer.title"]}>
            <Input id="offerTitle" name="offerTitle" required maxLength={40} defaultValue={defaults?.title ?? "Double stamps"} />
          </Field>
          <Field label="Details" htmlFor="offerDescription" error={errors?.["offer.description"]} className="sm:col-span-2">
            <Input
              id="offerDescription"
              name="offerDescription"
              maxLength={140}
              defaultValue={defaults?.description ?? "Earn 2 stamps on your next visit."}
            />
          </Field>
          {needsValue ? (
            <Field
              label={kind === "bonus_stamps" ? "Bonus stamps" : "Percent off"}
              htmlFor="offerValue"
              error={errors?.["offer.value"]}
            >
              <Input
                id="offerValue"
                name="offerValue"
                type="number"
                min={1}
                max={kind === "bonus_stamps" ? 10 : 100}
                defaultValue={defaults?.value && defaults.value > 0 ? defaults.value : kind === "bonus_stamps" ? 1 : 10}
              />
            </Field>
          ) : (
            <input type="hidden" name="offerValue" value="0" />
          )}
          <Field
            label="Valid for (days)"
            htmlFor="offerValidDays"
            hint="0 means it ends at the end of the same day."
            error={errors?.["offer.validDays"]}
          >
            <Input id="offerValidDays" name="offerValidDays" type="number" min={0} max={90} defaultValue={defaults?.validDays ?? 7} />
          </Field>
        </div>
      ) : null}
    </div>
  );
}
