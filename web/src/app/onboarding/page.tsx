import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/misc";
import { requireCreator } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { ConnectStep, parseConnectError } from "./_components/connect-step";
import { StepIndicator } from "./_components/step-indicator";
import { CompetitorsStep, ImportStep, ProfileStep, QuestionsStep } from "./_components/steps";

export const metadata: Metadata = { title: "Set up your profile" };

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <Onboarding searchParams={searchParams} />
    </Suspense>
  );
}

// Onboarding exists to build the creator profile fast. Which step shows is
// decided by the account, not the URL, so a reload or a second device lands in
// the same place.
async function Onboarding({ searchParams }: Pick<PageProps<"/onboarding">, "searchParams">) {
  const creator = await requireCreator();
  const step = creator.onboardingStep;
  if (step === "done") redirect("/dashboard");

  return (
    <div className="flex flex-col gap-10">
      <StepIndicator current={step} />
      {step === "connect" ? (
        <ConnectStep metaConfigured={Boolean(env.meta)} error={parseConnectError((await searchParams).ig_error)} />
      ) : null}
      {step === "import" ? <ImportStep creator={creator} /> : null}
      {step === "questions" ? <QuestionsStep creator={creator} /> : null}
      {step === "competitors" ? <CompetitorsStep creator={creator} /> : null}
      {step === "profile" ? <ProfileStep creator={creator} /> : null}
    </div>
  );
}

function OnboardingSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-3 w-24" />
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: 5 }, (_unused, index) => (
            <Skeleton key={index} className="h-1.5 rounded-full" />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-11 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
