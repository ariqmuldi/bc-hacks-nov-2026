import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { centsToDollarsInput } from "@/lib/services/staff-utils";
import { ProgramForm } from "./_components/program-form";

export const metadata: Metadata = { title: "Program" };

export default function ProgramPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProgramRules />
    </Suspense>
  );
}

async function ProgramRules() {
  const { program } = await requireBusiness();

  return (
    <>
      <PageHeader
        title="Program"
        description="The rules of your stamp card. Time-limited perks like double stamps are set up in Promotions."
      />

      <Card>
        <CardHeader
          title="Stamp card rules"
          description="Changing a rule never erases anyone's stamps. You'll see who is affected before you save."
        />
        <CardBody>
          <ProgramForm
            initial={{
              name: program.name,
              stampsRequired: String(program.stampsRequired),
              stampsPerVisit: String(program.stampsPerVisit),
              rewardTitle: program.rewardTitle,
              rewardDescription: program.rewardDescription,
              rewardValue: centsToDollarsInput(program.rewardValueCents),
              rewardCost: centsToDollarsInput(program.rewardCostCents),
              welcomeStamps: String(program.welcomeStamps),
              cooldownMinutes: String(program.cooldownMinutes),
              dailyMaxStamps: String(program.dailyMaxStamps),
              rewardExpiryDays: program.rewardExpiryDays === null ? "" : String(program.rewardExpiryDays),
              terms: program.terms,
            }}
          />
        </CardBody>
      </Card>
    </>
  );
}
