import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { walletCardCounts } from "@/lib/services/businesses";
import { can } from "@/lib/domain/roles";
import { todayHoursLabel } from "@/lib/time";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { DesignEditor } from "./_components/design-editor";

export const metadata: Metadata = { title: "Card design" };

export default function CardDesignPage() {
  return (
    <>
      <PageHeader
        title="Card design"
        description="This is the card customers carry in Apple Wallet and Google Wallet. Change it any time; published changes reach every card on its own."
      />
      <Suspense fallback={<PageSkeleton />}>
        <Designer />
      </Suspense>
    </>
  );
}

async function Designer() {
  const { business, program, role } = await requireBusiness();
  const db = await getDb();
  const now = new Date();
  const counts = await walletCardCounts(db, business.id);
  const reach = {
    // Without the Apple keys there's no pass to push, so those cards can't update.
    appleWallet: isAppleWalletConfigured() ? counts.appleWallet : 0,
    googleWallet: isGoogleWalletConfigured() ? counts.googleWallet : null,
  };
  const hours = todayHoursLabel(business.hours, business.timezone, now);

  return (
    <>
      <DesignEditor
        // Remount with fresh state after a publish changes the saved design.
        key={business.designVersion}
        initial={business.design}
        businessName={business.name}
        stampsRequired={program.stampsRequired}
        rewardTitle={program.rewardTitle}
        reach={reach}
        canPublish={can(role, "card")}
      />
      <Card>
        <CardHeader
          title="Back of the card"
          description="Customers see this when they flip the card over. It's filled in from your profile and program."
        />
        <CardBody>
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            <BackField label="Terms" value={program.terms || "Add terms in Program & offers."} href="/dashboard/program" />
            <BackField
              label="Hours today"
              value={hours ?? "Add opening hours in Settings."}
              href="/dashboard/settings"
            />
            <BackField
              label="Address"
              value={[business.address, business.city].filter(Boolean).join(", ") || "Add your address in Settings."}
              href="/dashboard/settings"
            />
            <BackField label="Contact" value={business.phone ?? "Add a phone number in Settings."} href="/dashboard/settings" />
            <BackField
              label="Messages"
              value="A link to turn promotions on or off, without losing the card."
              href={null}
            />
            <BackField label="Loop app" value="Find more rewards near you: get the app." href={null} />
          </dl>
        </CardBody>
      </Card>
    </>
  );
}

function BackField({ label, value, href }: { label: string; value: string; href: string | null }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold tracking-wider text-faint uppercase">{label}</dt>
      <dd className="mt-0.5 text-ink-2">
        {value}{" "}
        {href ? (
          <Link href={href} className="text-[13px] font-medium text-ink underline underline-offset-4">
            Edit
          </Link>
        ) : null}
      </dd>
    </div>
  );
}
