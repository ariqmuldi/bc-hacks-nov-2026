import { Hourglass } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CustomerShell, MessageScreen, Panel } from "@/components/customer/brand";
import { InviteBanner, JoinHeader, JoinPreview } from "@/components/customer/tap-views";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { getStaffContext } from "@/lib/auth/dal";
import { readDeviceToken, readReferralCode } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { getUserAgent, platformFromUserAgent, requestNow } from "@/lib/request";
import { consumerForDeviceToken, loadContextBySlug } from "@/lib/services/cards";
import { findCardForConsumer, toBrandView } from "@/lib/services/customer-view";
import { inviteForJoin } from "@/lib/services/referrals";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { QrJoin } from "./_components/qr-join";

export const metadata: Metadata = { title: "Get your card" };

export default function JoinPage(props: PageProps<"/j/[slug]">) {
  return (
    <Suspense fallback={<JoinFallback />}>
      <Join params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Join({ params, searchParams }: Pick<PageProps<"/j/[slug]">, "params" | "searchParams">) {
  await requestNow();
  const { slug } = await params;
  const { ref } = await searchParams;
  const db = await getDb();
  const ctx = await loadContextBySlug(db, slug);
  if (!ctx) notFound();

  // Already a member on this phone: show their card instead of a second sign-up.
  const consumer = await consumerForDeviceToken(db, await readDeviceToken());
  const existing = consumer ? await findCardForConsumer(db, ctx.business.id, consumer.consumerId) : null;
  if (existing && !existing.removedAt) redirect(`/c/${existing.accessToken}`);

  // A friend's invite, from the link itself or remembered from opening it earlier. It
  // only shows when it would apply: right business, referrals on, not the inviter's own phone.
  const code = (Array.isArray(ref) ? ref[0] : ref) ?? (await readReferralCode());
  const invite = await inviteForJoin(db, code, ctx.business.id, consumer?.consumerId ?? null);

  const brand = await toBrandView(db, ctx);
  const isTeam = brand.live ? false : (await getStaffContext(slug)) !== null;
  if (!brand.live && !isTeam) {
    return (
      <MessageScreen
        design={brand.design}
        icon={<Hourglass aria-hidden="true" />}
        title={`${brand.name} isn't live yet`}
        body={<p>They&apos;re still setting up their card. Check back soon, or ask at the counter.</p>}
      >
        <LinkButton href="/app" variant="secondary" size="lg">
          Find other rewards near you
        </LinkButton>
      </MessageScreen>
    );
  }

  return (
    <CustomerShell design={brand.design} header={<JoinHeader brand={brand} />}>
      {invite ? <InviteBanner brand={brand} invite={invite} /> : null}
      <JoinPreview brand={brand} invite={invite} />
      {isTeam ? (
        <p className="rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-warn">
          Test mode: this program isn&apos;t live, so only your signed-in team can join.
        </p>
      ) : null}
      <Panel>
        <QrJoin
          brand={brand}
          referralCode={invite?.code ?? null}
          platform={platformFromUserAgent(await getUserAgent())}
          wallets={{ apple: isAppleWalletConfigured(), google: isGoogleWalletConfigured() }}
        />
      </Panel>
      <p className="px-1 text-[13px] text-muted">
        Joining here gives you the card. To collect a stamp, tap your phone at the counter when you buy something.
      </p>
    </CustomerShell>
  );
}

function JoinFallback() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas" role="status" aria-label="Loading">
      <div className="h-56 rounded-b-[36px] bg-sunken" />
      <div className="mx-auto -mt-12 flex w-full max-w-md flex-col gap-4 px-5">
        <Skeleton className="h-56 rounded-[22px] bg-line" />
        <Skeleton className="h-40 rounded-3xl bg-line" />
      </div>
    </div>
  );
}
