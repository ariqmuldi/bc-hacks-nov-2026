"use client";

import { useActionState } from "react";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { CampaignVariant, OfferTemplate } from "@/lib/db/json-types";
import type { MessageVars } from "@/lib/domain/message-text";
import { MessageFields, OfferFields } from "../../_components/campaign-fields";
import { saveCampaignAction } from "../../actions";

type Props = {
  campaign: {
    id: string;
    kind: "automation" | "broadcast";
    messageKind: "transactional" | "marketing";
    variants: CampaignVariant[];
    offerTemplate: OfferTemplate | null;
    holdoutPercent: number;
    priority: number;
    cooldownDays: number;
    weeklyBudgetCents: number | null;
  };
  /** Wording offered as version B when the owner starts a test and hasn't written one. */
  suggestedAlternate: string;
  businessName: string;
  vars: MessageVars;
};

/** Edit form for an automation or an unsent broadcast: wording, A/B test, offer and limits. */
export function CampaignEditor({ campaign, suggestedAlternate, businessName, vars }: Props) {
  const [state, action] = useActionState(saveCampaignAction, null);
  const [a, b] = campaign.variants;
  const totalWeight = (a?.weight ?? 0) + (b?.weight ?? 0);
  const shareB = b && totalWeight > 0 ? Math.round((b.weight / totalWeight) * 100) : 50;
  const marketing = campaign.messageKind === "marketing";
  const automation = campaign.kind === "automation";

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="campaignId" value={campaign.id} />
      <MessageFields
        businessName={businessName}
        vars={vars}
        defaults={{
          bodyA: a?.body ?? "",
          bodyB: b?.body ?? suggestedAlternate,
          testEnabled: Boolean(b),
          shareB,
        }}
        showShare={automation}
        errors={state?.fields}
      >
        {marketing ? <OfferFields defaults={campaign.offerTemplate} errors={state?.fields} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
        {marketing ? (
          <Field
            label="Holdout group (%)"
            htmlFor="holdoutPercent"
            error={state?.fields?.holdoutPercent}
            hint="Gets nothing, so lift can be measured. 0 to 50."
          >
            <Input id="holdoutPercent" name="holdoutPercent" type="number" min={0} max={50} defaultValue={campaign.holdoutPercent} />
          </Field>
        ) : (
          <input type="hidden" name="holdoutPercent" value="0" />
        )}
        {automation ? (
          <>
            <Field
              label="Priority"
              htmlFor="priority"
              error={state?.fields?.priority}
              hint="0 to 100. When several automations fit one customer, the highest sends."
            >
              <Input id="priority" name="priority" type="number" min={0} max={100} defaultValue={campaign.priority} />
            </Field>
            <Field
              label="Repeat after (days)"
              htmlFor="cooldownDays"
              error={state?.fields?.cooldownDays}
              hint="Soonest the same customer can get this again."
            >
              <Input id="cooldownDays" name="cooldownDays" type="number" min={0} max={3650} defaultValue={campaign.cooldownDays} />
            </Field>
            {marketing ? (
              <Field
                label="Weekly offer budget ($)"
                htmlFor="weeklyBudget"
                error={state?.fields?.weeklyBudget}
                hint="Stops handing out offers past this estimated cost. Empty means no cap."
              >
                <Input
                  id="weeklyBudget"
                  name="weeklyBudget"
                  type="number"
                  min={0}
                  step="1"
                  defaultValue={campaign.weeklyBudgetCents === null ? "" : campaign.weeklyBudgetCents / 100}
                />
              </Field>
            ) : (
              <input type="hidden" name="weeklyBudget" value="" />
            )}
          </>
        ) : (
          <>
            <input type="hidden" name="priority" value={campaign.priority} />
            <input type="hidden" name="cooldownDays" value={campaign.cooldownDays} />
            <input type="hidden" name="weeklyBudget" value="" />
          </>
        )}
        </div>
      </MessageFields>

      {state ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}
      <div>
        <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
      </div>
    </form>
  );
}
