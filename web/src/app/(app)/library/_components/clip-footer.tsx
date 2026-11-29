"use client";

import { useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { deleteClip } from "../actions";

type Props = {
  clipId: string;
  /** What the clip is called, for the screen reader labels. */
  name: string;
  /** The clip's details, shown until the creator asks to delete it. */
  children: ReactNode;
};

/** The text under a library clip, with a delete button that asks before it deletes. */
export function ClipFooter({ clipId, name, children }: Props) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <form action={deleteClip.bind(null, clipId)} className="flex flex-col gap-2">
        <p className="text-[13px] leading-snug text-ink-soft">
          Delete this clip for good? Cuts already rendered keep working.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <SubmitButton variant="danger" size="sm" pendingLabel="Deleting…" aria-label={`Delete ${name}`}>
            Delete
          </SubmitButton>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            Keep
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-start justify-between gap-1">
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="-mt-1 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-wash hover:text-coral-deep focus-visible:outline-2 focus-visible:outline-ink"
        aria-label={`Delete ${name}`}
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </div>
  );
}
