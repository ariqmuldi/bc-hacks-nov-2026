"use client";

import { Pause } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { setStatusAction } from "../actions";

/**
 * Pause asks first, because one misclick would switch the program off at the till.
 * Once the action runs the page refreshes into the paused state, which replaces this button.
 */
export function PauseProgramButton() {
  return (
    <Dialog
      trigger={
        <>
          <Pause aria-hidden="true" />
          Pause the program
        </>
      }
      title="Pause the program?"
    >
      <PauseForm />
    </Dialog>
  );
}

function PauseForm() {
  const { close } = useDialog();
  return (
    <form action={setStatusAction} className="flex flex-col gap-4">
      <input type="hidden" name="status" value="paused" />
      <div className="flex flex-col gap-2 text-sm text-ink-2">
        <p>Customers can&apos;t join or collect stamps, and promotions stop.</p>
        <p>Rewards already earned still work. You can resume any time.</p>
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <SubmitButton variant="danger" pendingLabel="Pausing…">
          Pause the program
        </SubmitButton>
      </div>
    </form>
  );
}
