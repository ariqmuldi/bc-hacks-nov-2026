"use client";

import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { LockScreenPreview, PhoneFrame } from "@/components/phone";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { OFFER_KINDS } from "@/lib/db/json-types";
import type { OfferKind, OfferTemplate } from "@/lib/db/json-types";
import { OFFER_KIND_LABELS } from "@/lib/domain/defaults";
import {
  FRIENDLY_TAGS,
  MESSAGE_HARD_LIMIT,
  MESSAGE_MAX_LENGTH,
  fromFriendlyTags,
  renderTemplate,
  toFriendlyTags,
} from "@/lib/domain/message-text";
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
  /** Fields shown above the message, in the same column (e.g. the name). */
  leading?: ReactNode;
  /** Fields shown below the message, in the same column, so the preview runs alongside all of them. */
  children?: ReactNode;
};

function Counter({ length }: { length: number }) {
  const tooLong = length > MESSAGE_MAX_LENGTH;
  return (
    <span className={tooLong ? "text-warn" : undefined}>
      About {length}/{MESSAGE_MAX_LENGTH} characters on the lock screen.
      {tooLong ? " It will be cut off there, so put the important part first." : ""}
    </span>
  );
}

type MessageBoxProps = {
  name: "bodyA" | "bodyB";
  label: string;
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  vars: MessageVars;
  tags: typeof FRIENDLY_TAGS;
  error?: string;
  placeholder: string;
  required?: boolean;
};

/**
 * One message box. The owner sees readable tags like [First name] and adds them with a click;
 * the hidden field sends the stored {first_name} form.
 */
function MessageBox({ name, label, value, onChange, onFocus, vars, tags, error, placeholder, required }: MessageBoxProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  const stored = fromFriendlyTags(value);

  function insert(tag: string) {
    const element = box.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    const before = value.slice(0, start);
    const spaceBefore = before.length > 0 && !/\s$/.test(before) ? " " : "";
    const text = `${spaceBefore}[${tag}]`;
    onChange(before + text + value.slice(end));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <Field label={label} htmlFor={`${name}-text`} error={error} hint={<Counter length={renderTemplate(stored, vars).length} />}>
      <Textarea
        ref={box}
        id={`${name}-text`}
        required={required}
        minLength={5}
        maxLength={MESSAGE_HARD_LIMIT + 40}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
        placeholder={placeholder}
      />
      <input type="hidden" name={name} value={stored} />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Add a detail that changes for each customer">
        <span className="text-[13px] text-muted">Add:</span>
        {tags.map((tag) => (
          <button
            key={tag.key}
            type="button"
            title={tag.description}
            onClick={() => insert(tag.label)}
            className="h-7 rounded-full border border-line bg-surface px-2.5 text-[13px] text-ink-2 hover:border-ink hover:text-ink"
          >
            + {tag.label}
          </button>
        ))}
      </div>
    </Field>
  );
}

/** Message wording with a live lock-screen preview, a length warning and an optional A/B wording (AUTO-15, AUTO-16). */
export function MessageFields({ businessName, vars, defaults, showShare, errors, leading, children }: MessageFieldsProps) {
  const [bodyA, setBodyA] = useState(() => toFriendlyTags(defaults.bodyA));
  const [bodyB, setBodyB] = useState(() => toFriendlyTags(defaults.bodyB));
  const [testing, setTesting] = useState(defaults.testEnabled);
  const [previewing, setPreviewing] = useState<"a" | "b">("a");
  const shown = testing && previewing === "b" ? bodyB : bodyA;
  const preview = renderTemplate(fromFriendlyTags(shown), vars) || "Your message will appear here.";
  // The expiry date only means something in reminders that already use it.
  const tags = FRIENDLY_TAGS.filter(
    (tag) => tag.key !== "expiry_date" || `${defaults.bodyA} ${defaults.bodyB}`.includes("{expiry_date}"),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
      <div className="flex min-w-0 flex-col gap-5">
        {leading}
        <MessageBox
          name="bodyA"
          label={testing ? "Message, version A" : "Message"}
          value={bodyA}
          onChange={setBodyA}
          onFocus={() => setPreviewing("a")}
          vars={vars}
          tags={tags}
          error={errors?.bodyA}
          placeholder="We miss you! Double stamps on your next visit this week."
          required
        />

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
            <MessageBox
              name="bodyB"
              label="Message, version B"
              value={bodyB}
              onChange={setBodyB}
              onFocus={() => setPreviewing("b")}
              vars={vars}
              tags={tags}
              error={errors?.bodyB}
              placeholder="It's been a minute. Come back this week for double stamps."
            />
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
          <input type="hidden" name="bodyB" value={fromFriendlyTags(bodyB)} />
        )}

        {children}
      </div>

      <div className="order-first flex flex-col items-center gap-2 self-start lg:sticky lg:top-6 lg:order-none">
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
        <p className="text-center text-xs text-muted">Preview with a sample customer. Wallet shows your business name as the title.</p>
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
