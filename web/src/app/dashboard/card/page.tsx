import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { LinkTabs } from "@/components/ui/tabs";
import { pluralize } from "@/lib/format";
import { walletCardCounts, vipCardCounts } from "@/lib/services/businesses";
import { publishReachText } from "@/lib/domain/publish-reach";
import { can } from "@/lib/domain/roles";
import { starterVipDesign } from "@/lib/domain/vip-card";
import { todayHoursLabel } from "@/lib/time";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { DesignEditor } from "./_components/design-editor";

export const metadata: Metadata = { title: "Card design" };

export default function CardDesignPage(props: PageProps<"/dashboard/card">) {
  return (
    <>
      <PageHeader title="Card design" />
      <Suspense fallback={<PageSkeleton />}>
        <Designer searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Designer({ searchParams }: Pick<PageProps<"/dashboard/card">, "searchParams">) {
  const { business, program, role } = await requireBusiness();
  const vipTab = (await searchParams).card === "vip";
  const db = await getDb();
  const now = new Date();
  const hours = todayHoursLabel(business.hours, business.timezone, now);
  const tabs = (
    <LinkTabs
      label="Which card"
      active={vipTab ? "vip" : "normal"}
      className="self-start"
      items={[
        { key: "normal", label: "Everyone", href: "/dashboard/card" },
        { key: "vip", label: business.vipDesign ? "VIP members" : "VIP members · off", href: "/dashboard/card?card=vip" },
      ]}
    />
  );

  if (vipTab) {
    const vip = await vipCardCounts(db, business.id);
    const enabled = business.vipDesign !== null;
    const reachNote = enabled
      ? `Showing on ${pluralize(vip.showing, "card")} now. ${pluralize(vip.vipMembers, "VIP")} in all; the rest switch at their next tap.`
      : `${pluralize(vip.vipMembers, "VIP")} right now. Each switches to this card at their next tap.`;
    return (
      <>
        {tabs}
        <p className="-mt-2 text-[13px] text-muted">
          Your top 10% of members by visits get this card. It replaces their normal card the next time they tap.
        </p>
        <DesignEditor
          // Kept mounted across publishes, so the confirmation stays on screen and a VIP
          // card that was turned off can be turned straight back on with the same design.
          key="vip"
          initial={{ ...(business.vipDesign ?? starterVipDesign(business.design)), rewardLine: business.design.rewardLine }}
          businessName={business.name}
          stampsRequired={program.stampsRequired}
          rewardTitle={program.rewardTitle}
          reachNote={reachNote}
          canPublish={can(role, "card")}
          vip={{ enabled }}
        />
      </>
    );
  }

  const counts = await walletCardCounts(db, business.id);
  const reach = {
    // Without the Apple keys there's no pass to push, so those cards can't update.
    appleWallet: isAppleWalletConfigured() ? counts.appleWallet : 0,
    googleWallet: isGoogleWalletConfigured() ? counts.googleWallet : null,
  };

  return (
    <>
      {tabs}
      <DesignEditor
        // Remount with fresh state after a publish changes the saved design.
        key={business.designVersion}
        initial={business.design}
        businessName={business.name}
        stampsRequired={program.stampsRequired}
        rewardTitle={program.rewardTitle}
        reachNote={publishReachText(reach)}
        canPublish={can(role, "card")}
      />
      <Card>
        <CardHeader title="Back of the card" />
        <CardBody>
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            <BackField label="Terms" value={program.terms || "Add terms in Program."} href="/dashboard/program" />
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
