import { ArrowRight, Check, CircleDashed } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { and, eq, sql } from "drizzle-orm";
import { logout } from "@/app/(auth)/actions";
import { Logo } from "@/components/logo";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, PageSkeleton } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { WalletCard } from "@/components/wallet-card";
import { getBusinessContext, requireUser } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { campaigns, staffMembers, tapKeys } from "@/lib/db/schema";
import { cn } from "@/lib/cn";
import { CreateBusinessForm } from "./_components/create-business-form";
import { enableRecommended, goLive } from "./actions";

export const metadata: Metadata = { title: "Set up your card" };

export default function OnboardingPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-5 py-8 sm:px-8">
      <header className="flex items-center justify-between">
        <Logo href="/" />
        <form action={logout}>
          <button type="submit" className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-sunken hover:text-ink">
            Sign out
          </button>
        </form>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Onboarding />
      </Suspense>
    </div>
  );
}

async function Onboarding() {
  const user = await requireUser();
  const context = await getBusinessContext();

  if (!context) {
    return (
      <>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Welcome, {user.name.split(" ")[0]}. Let&apos;s make your card.</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Tell us about your business and pick a starting point. Most owners are issuing cards within 15 minutes.
          </p>
        </div>
        <CreateBusinessForm />
      </>
    );
  }

  const { business, program } = context;
  const db = await getDb();
  const [staff] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(staffMembers)
    .where(eq(staffMembers.businessId, business.id));
  const [activeAutomations] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(campaigns)
    .where(and(eq(campaigns.businessId, business.id), eq(campaigns.kind, "automation"), eq(campaigns.status, "active")));
  const [keys] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tapKeys)
    .where(eq(tapKeys.businessId, business.id));
  const isLive = business.status === "live";
  const automationsOn = (activeAutomations?.count ?? 0) > 0;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            {isLive ? `${business.name} is live` : `Almost there, ${user.name.split(" ")[0]}`}
          </h1>
          <p className="mt-2 max-w-2xl text-muted">
            {isLive
              ? "Customers can join with a tap. Everything below can still be changed at any time."
              : "Your card is ready to go. Check these off in any order, then go live."}
          </p>
        </div>
        <LinkButton href="/dashboard" variant="secondary">
          Go to dashboard
        </LinkButton>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ol className="flex flex-col gap-3">
          <Step done title="Create your business and stamp card" detail={`${program.stampsRequired} stamps for a ${program.rewardTitle.toLowerCase()}.`} />
          <Step
            done={business.designVersion > 1}
            title="Make the card yours"
            detail="Upload your logo, pick colors and preview the card in Apple Wallet and Google Wallet."
            action={
              <LinkButton href="/dashboard/card" variant="secondary" size="sm">
                Open the designer
              </LinkButton>
            }
          />
          <Step
            done={false}
            optional
            title="Check the rules"
            detail="Cooldown between stamps, reward expiry, welcome stamp and terms all have sensible defaults."
            action={
              <LinkButton href="/dashboard/program" variant="secondary" size="sm">
                Review program
              </LinkButton>
            }
          />
          <Step
            done={(keys?.count ?? 0) > 0}
            title="Get ready at the counter"
            detail="Print the poster so customers can join today. Open the counter display on a tablet, or program an NFC tag as your tap key."
            action={
              <div className="flex flex-wrap gap-2">
                <LinkButton href={`/poster/${business.slug}`} variant="secondary" size="sm" external>
                  Print the poster
                </LinkButton>
                <LinkButton href="/dashboard/tap-keys" variant="secondary" size="sm">
                  Tap keys
                </LinkButton>
              </div>
            }
          />
          <Step
            done={business.latitude !== null && business.longitude !== null}
            title="Put yourself on the map"
            detail="The Loop app lists nearby businesses by location, so it needs yours. Add your coordinates and opening hours in Settings."
            action={
              <LinkButton href="/dashboard/settings" variant="secondary" size="sm">
                Open settings
              </LinkButton>
            }
          />
          <Step
            done={(staff?.count ?? 0) > 0}
            optional
            title="Add your staff"
            detail="Give each person a PIN for staff mode, where they can scan cards, handle group orders and redeem rewards."
            action={
              <LinkButton href="/dashboard/team" variant="secondary" size="sm">
                Add staff
              </LinkButton>
            }
          />
          <Step
            done={automationsOn}
            title="Turn on the recommended messages"
            detail="Welcome, Reward ready, Reward expiring and Win-back. They respect a weekly limit and quiet hours, and you can edit every word later."
            action={
              automationsOn ? null : (
                <form action={enableRecommended}>
                  <SubmitButton variant="secondary" size="sm" pendingLabel="Turning on…">
                    Turn on all four
                  </SubmitButton>
                </form>
              )
            }
          />
          <Step
            done={isLive}
            title="Go live"
            detail={
              isLive
                ? business.verifiedAt
                  ? "You're live and listed in the Loop app."
                  : "You're live. You'll appear in the Loop app once our team verifies your business."
                : "Start issuing cards. You'll appear in the Loop app once our team verifies your business."
            }
            action={
              isLive ? null : (
                <form action={goLive}>
                  <SubmitButton variant="brand" pendingLabel="Going live…">
                    Go live
                    <ArrowRight aria-hidden="true" />
                  </SubmitButton>
                </form>
              )
            }
          />
        </ol>

        <aside className="lg:sticky lg:top-8">
          <WalletCard
            design={business.design}
            businessName={business.name}
            stamps={1}
            stampsRequired={program.stampsRequired}
            rewardTitle={program.rewardTitle}
            message={`Welcome to ${business.name}! 1/${program.stampsRequired}.`}
          />
          <Card className="mt-4">
            <CardBody className="text-[13px] text-muted">
              Customers join by scanning your poster or with a tap at the counter. They never need an app or an
              account.
            </CardBody>
          </Card>
        </aside>
      </div>
    </>
  );
}

type StepProps = { done: boolean; optional?: boolean; title: string; detail: string; action?: ReactNode };

function Step({ done, optional, title, detail, action }: StepProps) {
  return (
    <li className="flex flex-wrap items-start gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
          done ? "bg-good-soft text-good" : "bg-sunken text-faint",
        )}
      >
        {done ? <Check className="size-4" aria-hidden="true" /> : <CircleDashed className="size-4" aria-hidden="true" />}
        <span className="sr-only">{done ? "Done" : "To do"}</span>
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[15px] font-medium text-ink">
          {title}
          {optional && !done ? <span className="ml-2 text-[13px] font-normal text-faint">Optional</span> : null}
        </p>
        <p className="mt-0.5 text-sm text-muted">{detail}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </li>
  );
}
