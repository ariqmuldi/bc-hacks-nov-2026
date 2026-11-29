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
      description="You can resume it from this page at any time."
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
        <p>
          Customers won&apos;t be able to join or collect stamps, automations stop sending, and you&apos;re hidden from
          the Loop app.
        </p>
        <p>
          Rewards they&apos;ve already earned can still be redeemed at the counter in staff mode. Cards stay in
          customers&apos; wallets and nothing is lost.
        </p>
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
