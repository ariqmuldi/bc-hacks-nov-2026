"use client";

import { Download } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { MONTHS, daysInMonth } from "@/components/customer/tap-copy";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { deleteMyDataAction, leaveProgramAction, saveBackupAction, setPromotionsAction } from "../actions";

type SwitchProps = { token: string; businessName: string; initial: boolean };

/** Promotions on/off (SEC-08). Stamp and reward updates keep coming either way. */
export function PromotionsSwitch({ token, businessName, initial }: SwitchProps) {
  const [optIn, setOptIn] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    const next = !optIn;
    setOptIn(next);
    setFailed(false);
    startTransition(async () => {
      try {
        const result = await setPromotionsAction(token, next);
        setOptIn(result.optIn);
        setFailed(!result.ok);
      } catch {
        setOptIn(!next);
        setFailed(true);
      }
    });
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p id="promotions-label" className="text-[15px] font-medium text-ink">
            Offers from {businessName}
          </p>
          <p className="text-[13px] text-muted">
            {optIn
              ? "On. A few messages a week at most."
              : "Off. You'll still get stamp and reward updates."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={optIn}
          aria-labelledby="promotions-label"
          disabled={pending}
          onClick={toggle}
          className={cn(
            "relative h-7 w-12 shrink-0 rounded-full transition-colors",
            optIn ? "bg-good" : "bg-line-strong",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform",
              optIn && "translate-x-5",
            )}
          />
        </button>
      </div>
      {failed ? (
        <p role="alert" className="mt-2 text-[13px] text-bad">
          That didn&apos;t save. Please try again.
        </p>
      ) : null}
    </div>
  );
}

export type BackupProfile = {
  firstName: string;
  phone: string;
  email: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
};

type BackupProps = { token: string; businessName: string; profile: BackupProfile; askBirthday: boolean };

/** Optional details (SEC-09). Each field says what it's for; clearing one removes it. */
export function BackupForm({ token, businessName, profile, askBirthday }: BackupProps) {
  const [state, action] = useActionState(saveBackupAction, null);
  const [month, setMonth] = useState(profile.birthdayMonth ? String(profile.birthdayMonth) : "");
  const dayCount = month ? daysInMonth(Number(month)) : 31;

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {state ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}
      <Field
        label="Phone number"
        htmlFor="phone"
        hint="Lets the team look up your card if you change phones or lose this link."
        error={state?.fields?.phone}
      >
        <Input id="phone" name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone} placeholder="250 555 0123" />
      </Field>
      <Field
        label="Email"
        htmlFor="email"
        hint="Another way for the team to find your card. Loop doesn't email offers."
        error={state?.fields?.email}
      >
        <Input id="email" name="email" type="email" autoComplete="email" defaultValue={profile.email} placeholder="you@example.com" />
      </Field>
      <Field
        label="First name"
        htmlFor="firstName"
        hint={`So the team at ${businessName} can greet you by name.`}
        error={state?.fields?.firstName}
      >
        <Input id="firstName" name="firstName" autoComplete="given-name" maxLength={40} defaultValue={profile.firstName} />
      </Field>
      {askBirthday ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-[13px] font-medium text-ink-2">Birthday</legend>
          <div className="mt-1.5 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2">
            <Select
              name="birthdayMonth"
              aria-label="Birthday month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              <option value="">Month</option>
              {MONTHS.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </Select>
            <Select
              name="birthdayDay"
              aria-label="Birthday day"
              defaultValue={profile.birthdayDay ? String(profile.birthdayDay) : ""}
            >
              <option value="">Day</option>
              {Array.from({ length: dayCount }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  {index + 1}
                </option>
              ))}
            </Select>
          </div>
          {state?.fields?.birthday ? (
            <p role="alert" className="text-[13px] text-bad">
              {state.fields.birthday}
            </p>
          ) : (
            <p className="text-[13px] text-muted">For a birthday treat. No year needed.</p>
          )}
        </fieldset>
      ) : null}
      <SubmitButton variant="secondary" pendingLabel="Saving…">
        Save details
      </SubmitButton>
    </form>
  );
}

function ConfirmForm({ run, label, pendingLabel }: { run: () => Promise<void>; label: string; pendingLabel: string }) {
  const { close } = useDialog();
  const [failed, setFailed] = useState(false);
  const action = async () => {
    try {
      await run();
      close();
    } catch (error) {
      // A redirect after success arrives as a thrown control-flow error; let it through.
      unstable_rethrow(error);
      setFailed(true);
    }
  };
  return (
    <form action={action} className="flex flex-col gap-3">
      {failed ? <FormMessage tone="error">That didn&apos;t work. Please try again.</FormMessage> : null}
      <SubmitButton variant="danger" size="lg" pendingLabel={pendingLabel}>
        {label}
      </SubmitButton>
    </form>
  );
}

type DataProps = { token: string; businessName: string; cardCount: number; canLeave: boolean };

/** Leaving a program and the data rights from SEC-13: download or delete everything. */
export function DataControls({ token, businessName, cardCount, canLeave }: DataProps) {
  return (
    <div className="flex flex-col items-start gap-1">
      <a
        href={`/c/${token}/export`}
        download
        className="flex h-10 items-center gap-2 rounded-xl px-2 text-sm font-medium text-ink-2 hover:bg-sunken"
      >
        <Download className="size-4" aria-hidden="true" />
        Download my data
      </a>
      {canLeave ? (
        <Dialog
          trigger="Leave this program"
          triggerVariant="ghost"
          triggerClassName="px-2"
          title={`Leave ${businessName}?`}
          description="Your card stops working and you won't get any more messages. Your stamps are kept in case you come back."
        >
          <ConfirmForm run={() => leaveProgramAction(token)} label="Leave the program" pendingLabel="Leaving…" />
        </Dialog>
      ) : null}
      <Dialog
        trigger="Delete my data"
        triggerVariant="danger"
        triggerClassName="mt-2"
        title="Delete everything about you?"
        description={
          cardCount > 1
            ? `This removes all ${cardCount} of your Loop cards, at every business, with their stamps, rewards and history. It can't be undone.`
            : "This removes your card with its stamps, rewards and history, and takes you off the business's customer list. It can't be undone."
        }
      >
        <ConfirmForm run={() => deleteMyDataAction(token)} label="Delete my data" pendingLabel="Deleting…" />
      </Dialog>
    </div>
  );
}
