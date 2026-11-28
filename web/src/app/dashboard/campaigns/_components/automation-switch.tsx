"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/cn";
import { toggleAutomationAction } from "../actions";

function SwitchButton({ active, name }: { active: boolean; name: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={active}
      aria-label={`${name} automation`}
      aria-busy={pending}
      disabled={pending}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60",
        active ? "bg-good" : "bg-line-strong",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-card transition-transform",
          active && "translate-x-5",
        )}
      />
    </button>
  );
}

/** On/off switch for one automation. Submits a form, so it also works before scripts load. */
export function AutomationSwitch({ campaignId, active, name }: { campaignId: string; active: boolean; name: string }) {
  return (
    <form action={toggleAutomationAction} className="flex">
      <input type="hidden" name="campaignId" value={campaignId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <SwitchButton active={active} name={name} />
    </form>
  );
}

/** Scrolls one element into view when the page opens, for links that point at a specific automation. */
export function ScrollIntoView({ targetId }: { targetId: string }) {
  useEffect(() => {
    document.getElementById(targetId)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [targetId]);
  return null;
}
