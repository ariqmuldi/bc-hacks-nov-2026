"use client";

import { Ban, Gift, MessageSquare, PlusCircle, ShieldCheck, Trash2 } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Checkbox, Field, FormMessage, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { MESSAGE_HARD_LIMIT, MESSAGE_MAX_LENGTH } from "@/lib/domain/message-text";
import {
  adjustStampsAction,
  grantRewardAction,
  saveNotesAction,
  sendMessageAction,
  setBlockedAction,
  voidRewardAction,
} from "../actions";
import type { ProfileActionState } from "../actions";

type Action = (previous: ProfileActionState, formData: FormData) => Promise<ProfileActionState>;

/**
 * Runs a server action from a form inside a dialog and closes the dialog when it
 * succeeds. The action is passed to the form as is, so the form still submits before
 * scripts have loaded.
 */
function useDialogAction(action: Action, closeOnSuccess = true) {
  const { close } = useDialog();
  const [state, formAction] = useActionState(action, null);
  useEffect(() => {
    if (closeOnSuccess && state?.ok) close();
  }, [state, close, closeOnSuccess]);
  return [state, formAction] as const;
}

/** Shows what went wrong. Success closes the dialog, so only `always` forms show it too. */
function Result({ state, always = false }: { state: ProfileActionState; always?: boolean }) {
  if (!state || (state.ok && !always)) return null;
  return <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage>;
}

function DialogButtons({ children }: { children: ReactNode }) {
  const { close } = useDialog();
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button variant="ghost" onClick={close}>
        Cancel
      </Button>
      {children}
    </div>
  );
}

// --- Adjust stamps --------------------------------------------------------------------------------

function AdjustForm({ cardId, stamps }: { cardId: string; stamps: number }) {
  const [state, action] = useDialogAction(adjustStampsAction);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="cardId" value={cardId} />
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Field label="What to do" htmlFor="adjust-direction">
          <Select id="adjust-direction" name="direction" defaultValue="add">
            <option value="add">Add stamps</option>
            <option value="remove" disabled={stamps === 0}>
              Remove stamps
            </option>
          </Select>
        </Field>
        <Field label="How many" htmlFor="adjust-amount">
          <Input id="adjust-amount" name="amount" type="number" min={1} max={20} defaultValue={1} required />
        </Field>
      </div>
      <Field
        label="Reason"
        htmlFor="adjust-reason"
        hint="Saved in the activity log with your name, so the team can see why."
      >
        <Input id="adjust-reason" name="reason" required minLength={3} maxLength={200} placeholder="Forgot to tap yesterday" />
      </Field>
      <Checkbox
        id="adjust-notify"
        name="notify"
        label="Tell the customer"
        description="Updates the message on their card, which shows on their lock screen."
      />
      <Result state={state} />
      <DialogButtons>
        <SubmitButton pendingLabel="Saving…">Save change</SubmitButton>
      </DialogButtons>
    </form>
  );
}

export function AdjustStampsDialog({ cardId, stamps, required }: { cardId: string; stamps: number; required: number }) {
  return (
    <Dialog
      trigger={
        <>
          <PlusCircle aria-hidden="true" />
          Adjust stamps
        </>
      }
      title="Adjust stamps"
      description={`They have ${stamps} of ${required}. Stamps past a full card become a reward and carry over.`}
    >
      <AdjustForm cardId={cardId} stamps={stamps} />
    </Dialog>
  );
}

// --- Grant a reward -------------------------------------------------------------------------------

function GrantForm({ cardId }: { cardId: string }) {
  const [state, action] = useDialogAction(grantRewardAction);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="cardId" value={cardId} />
      <Field label="Reason" htmlFor="grant-reason" hint="Saved in the activity log with your name.">
        <Input id="grant-reason" name="reason" required minLength={3} maxLength={200} placeholder="Apology for a wrong order" />
      </Field>
      <Checkbox
        id="grant-notify"
        name="notify"
        defaultChecked
        label="Tell the customer"
        description="Shows on their lock screen that a reward was added."
      />
      <Result state={state} />
      <DialogButtons>
        <SubmitButton pendingLabel="Adding…">Add reward</SubmitButton>
      </DialogButtons>
    </form>
  );
}

export function GrantRewardDialog({ cardId, rewardTitle }: { cardId: string; rewardTitle: string }) {
  return (
    <Dialog
      trigger={
        <>
          <Gift aria-hidden="true" />
          Grant reward
        </>
      }
      title={`Grant a ${rewardTitle.toLowerCase()}`}
      description="Adds one reward to their card without changing their stamps."
    >
      <GrantForm cardId={cardId} />
    </Dialog>
  );
}

// --- Void a reward --------------------------------------------------------------------------------

function VoidForm({ rewardId }: { rewardId: string }) {
  const [state, action] = useDialogAction(voidRewardAction);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="rewardId" value={rewardId} />
      <Field label="Reason" htmlFor={`void-reason-${rewardId}`} hint="Saved in the activity log with your name.">
        <Input id={`void-reason-${rewardId}`} name="reason" required minLength={3} maxLength={200} placeholder="Earned from a mistaken stamp" />
      </Field>
      <Result state={state} />
      <DialogButtons>
        <SubmitButton variant="danger" pendingLabel="Voiding…">
          Void reward
        </SubmitButton>
      </DialogButtons>
    </form>
  );
}

export function VoidRewardDialog({ rewardId, rewardTitle }: { rewardId: string; rewardTitle: string }) {
  return (
    <Dialog
      trigger={
        <>
          <Trash2 aria-hidden="true" />
          Void
        </>
      }
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`Void this ${rewardTitle.toLowerCase()}`}
      title={`Void this ${rewardTitle.toLowerCase()}?`}
      description="The customer won't be able to use it. This can't be undone, but you can grant a new one."
    >
      <VoidForm rewardId={rewardId} />
    </Dialog>
  );
}

// --- Block / unblock ------------------------------------------------------------------------------

function BlockForm({ cardId, blocked }: { cardId: string; blocked: boolean }) {
  const [state, action] = useDialogAction(setBlockedAction);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="cardId" value={cardId} />
      <input type="hidden" name="blocked" value={blocked ? "false" : "true"} />
      <Field label="Reason" htmlFor="block-reason" hint="Saved in the audit log with your name.">
        <Input
          id="block-reason"
          name="reason"
          required
          minLength={3}
          maxLength={200}
          placeholder={blocked ? "Sorted out with the customer" : "Stamps from a copied tap link"}
        />
      </Field>
      <Result state={state} />
      <DialogButtons>
        <SubmitButton variant={blocked ? "primary" : "danger"} pendingLabel="Saving…">
          {blocked ? "Unblock card" : "Block card"}
        </SubmitButton>
      </DialogButtons>
    </form>
  );
}

export function BlockDialog({ cardId, blocked }: { cardId: string; blocked: boolean }) {
  return (
    <Dialog
      trigger={
        blocked ? (
          <>
            <ShieldCheck aria-hidden="true" />
            Unblock
          </>
        ) : (
          <>
            <Ban aria-hidden="true" />
            Block
          </>
        )
      }
      triggerVariant={blocked ? "secondary" : "danger"}
      title={blocked ? "Unblock this card?" : "Block this card?"}
      description={
        blocked
          ? "It will be able to earn stamps, redeem rewards and get messages again."
          : "A blocked card keeps its history but can't earn stamps, redeem rewards or get messages. Use it when you suspect abuse."
      }
    >
      <BlockForm cardId={cardId} blocked={blocked} />
    </Dialog>
  );
}

// --- Message one customer -------------------------------------------------------------------------

function MessageForm({ cardId, capPerWeek }: { cardId: string; capPerWeek: number }) {
  const [state, action] = useDialogAction(sendMessageAction, false);
  const [body, setBody] = useState("");
  const { close } = useDialog();
  const tooLong = body.length > MESSAGE_MAX_LENGTH;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="cardId" value={cardId} />
      <Field
        label="Message"
        htmlFor="direct-body"
        hint={
          <span className={tooLong ? "text-warn" : undefined}>
            {body.length}/{MESSAGE_MAX_LENGTH} characters.
            {tooLong ? " Longer messages get cut off on the lock screen." : ""}
          </span>
        }
      >
        <Textarea
          id="direct-body"
          name="body"
          required
          minLength={5}
          maxLength={MESSAGE_HARD_LIMIT}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Thanks for the kind review! Your next coffee is on us."
        />
      </Field>
      <p className="text-[13px] text-muted">
        This counts as one of their {capPerWeek} promotional messages this week, respects quiet hours, and is skipped
        if they turned promotions off.
      </p>
      <Result state={state} always />
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="ghost" onClick={close}>
          {state?.ok ? "Done" : "Cancel"}
        </Button>
        <SubmitButton pendingLabel="Sending…">Send message</SubmitButton>
      </div>
    </form>
  );
}

export function MessageDialog({ cardId, capPerWeek, disabled }: { cardId: string; capPerWeek: number; disabled?: boolean }) {
  if (disabled) return null;
  return (
    <Dialog
      trigger={
        <>
          <MessageSquare aria-hidden="true" />
          Send a message
        </>
      }
      title="Message this customer"
      description="It appears in the offer area of their card and on their lock screen."
    >
      <MessageForm cardId={cardId} capPerWeek={capPerWeek} />
    </Dialog>
  );
}

// --- Notes and tags -------------------------------------------------------------------------------

export function NotesForm({ cardId, notes, tags }: { cardId: string; notes: string; tags: string[] }) {
  const [state, action] = useActionState(saveNotesAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="cardId" value={cardId} />
      <Field label="Tags" htmlFor="notes-tags" hint="Separate with commas, for example: staff, oat milk.">
        <Input id="notes-tags" name="tags" defaultValue={tags.join(", ")} maxLength={400} />
      </Field>
      <Field label="Notes" htmlFor="notes-body" hint="Only your team sees these.">
        <Textarea id="notes-body" name="notes" defaultValue={notes} maxLength={2000} />
      </Field>
      {state ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}
      <div>
        <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">
          Save notes
        </SubmitButton>
      </div>
    </form>
  );
}
