import { ChevronRight, DoorOpen, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BrandMark, CustomerShell, MessageScreen, Panel } from "@/components/customer/brand";
import { customerHistoryText, walletChoices } from "@/components/customer/tap-copy";
import { WalletButtons } from "@/components/customer/wallet-buttons";
import { Skeleton } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { getDb } from "@/lib/db/client";
import { describeEvent } from "@/lib/domain/event-text";
import type { EventTone } from "@/lib/domain/event-text";
import { getBaseUrl, getUserAgent, platformFromUserAgent, requestNow } from "@/lib/request";
import { cardByAccessToken, cardHistory, toBrandView, toCardView, walletEntries } from "@/lib/services/customer-view";
import { referralSummary } from "@/lib/services/referrals";
import { formatRelative } from "@/lib/time";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { CardArrival } from "./_components/card-arrival";
import { CardLive } from "./_components/card-live";
import { InvitePanel } from "./_components/invite-panel";
import { BackupForm, DataControls, PromotionsSwitch } from "./_components/card-settings";
import { rejoinAction } from "./actions";

export const metadata: Metadata = {
  title: "Your card",
  // The link is the key to the card, so it must never end up in a search index.
  robots: { index: false, follow: false },
};

export default function CardPage(props: PageProps<"/c/[token]">) {
  return (
    <Suspense fallback={<CardFallback />}>
      <CardContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

const TONE_DOTS: Record<EventTone, string> = {
  good: "bg-good",
  brand: "bg-brand",
  info: "bg-series-1",
  warn: "bg-warn",
  bad: "bg-bad",
  neutral: "bg-faint",
};

async function CardContent({ params, searchParams }: Pick<PageProps<"/c/[token]">, "params" | "searchParams">) {
  const now = await requestNow();
  const { token } = await params;
  const query = await searchParams;
  const db = await getDb();
  const found = await cardByAccessToken(db, token);
  if (!found) notFound();
  const { card, ctx } = found;

  const brand = await toBrandView(db, ctx);
  const view = await toCardView(db, card, ctx, now);
  const cardCount = (await walletEntries(db, card.consumerId, now)).length + (card.removedAt ? 1 : 0);

  if (card.removedAt) {
    return (
      <MessageScreen
        design={brand.design}
        icon={<DoorOpen aria-hidden="true" />}
        title={`You've left ${brand.name}`}
        body={
          <p>
            You won&apos;t get any more messages. Your {view.stamps} stamp{view.stamps === 1 ? " is" : "s are"} kept in case
            you come back.
          </p>
        }
      >
        <form action={rejoinAction}>
          <input type="hidden" name="token" value={token} />
          <SubmitButton variant="brand" size="lg" className="w-full" pendingLabel="Bringing your card back…">
            Rejoin and keep my stamps
          </SubmitButton>
        </form>
        <DataControls token={token} businessName={brand.name} cardCount={Math.max(1, cardCount)} canLeave={false} />
      </MessageScreen>
    );
  }

  const history = await cardHistory(db, card.id, 12);
  const platform = platformFromUserAgent(await getUserAgent());
  const wallets = { apple: isAppleWalletConfigured(), google: isGoogleWalletConfigured() };
  const hasWalletButton = walletChoices(platform, wallets).length > 0;
  const referral = await referralSummary(db, card, ctx.program, await getBaseUrl());

  return (
    <CustomerShell
      design={brand.design}
      header={
        <div className="flex items-center gap-3">
          <BrandMark design={brand.design} name={brand.name} />
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[var(--brand-label)]">Your card at</p>
            <h1 className="truncate text-2xl font-semibold tracking-tight">{brand.name}</h1>
          </div>
        </div>
      }
    >
      <CardArrival
        token={token}
        businessName={brand.name}
        isNew={query.new === "1"}
        passFailed={query.pass === "failed"}
        platform={platform}
        wallets={wallets}
      />
      <CardLive brand={brand} initial={view} />

      {card.blockedAt ? (
        <p role="alert" className="rounded-2xl border border-bad/25 bg-bad-soft px-4 py-3 text-sm text-bad">
          This card can&apos;t collect stamps right now. Please speak to the team at {brand.name}.
        </p>
      ) : null}

      {hasWalletButton ? (
        <WalletButtons accessToken={token} platform={platform} wallets={wallets} />
      ) : (
        <Panel className="py-4">
          <p className="text-[15px] font-medium text-ink">This page is your card</p>
          <p className="mt-0.5 text-sm text-muted">
            It&apos;s saved on this phone and updates by itself. Add it to your Home Screen from your browser&apos;s share
            menu so it&apos;s one tap away.
          </p>
        </Panel>
      )}

      {referral ? (
        <InvitePanel
          businessName={brand.name}
          url={referral.url}
          friendStamps={referral.friendStamps}
          friendStartStamps={referral.friendStartStamps}
          referrerStamps={referral.referrerStamps}
          friendsJoined={referral.friendsJoined}
          friendsRewarded={referral.friendsRewarded}
        />
      ) : null}

      <Link
        href="/app"
        className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-4 shadow-card transition-colors hover:bg-sunken"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-sunken text-ink-2">
          <Store className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-ink">Find more rewards near you</span>
          <span className="block text-[13px] text-muted">Get the Loop app to see every local program.</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
      </Link>

      <Panel>
        <h2 className="text-[15px] font-semibold text-ink">Recent activity</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Your stamps and rewards will show up here.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {history.map((event) => {
              const base = describeEvent(event);
              const text = customerHistoryText({
                type: event.type,
                stampsDelta: event.stampsDelta,
                title: base.title,
                detail: base.detail,
                rewardTitle: event.meta?.rewardTitle ?? null,
                referralRole: event.meta?.referralRole ?? null,
              });
              return (
                <li key={event.id} className="flex items-start gap-3">
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE_DOTS[base.tone])} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">{text.title}</p>
                    {text.detail ? <p className="text-[13px] text-muted">{text.detail}</p> : null}
                  </div>
                  <time dateTime={event.createdAt.toISOString()} className="shrink-0 text-[13px] text-muted">
                    {formatRelative(event.createdAt, now)}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel>
        <h2 className="text-[15px] font-semibold text-ink">Messages</h2>
        <div className="mt-3">
          <PromotionsSwitch token={token} businessName={brand.name} initial={card.marketingOptIn} />
        </div>
      </Panel>

      <Panel id="backup" className="scroll-mt-6">
        <h2 className="text-[15px] font-semibold text-ink">Back up your card</h2>
        <p className="mt-0.5 mb-4 text-[13px] text-muted">
          All optional. Your card works without any of this, and {brand.name} only sees what you add here.
        </p>
        <BackupForm
          token={token}
          businessName={brand.name}
          askBirthday={brand.birthdayTreat || card.birthdayMonth !== null}
          profile={{
            firstName: card.displayName ?? "",
            phone: card.phone ?? "",
            email: card.email ?? "",
            birthdayMonth: card.birthdayMonth,
            birthdayDay: card.birthdayDay,
          }}
        />
      </Panel>

      <Panel>
        <h2 className="text-[15px] font-semibold text-ink">Your data</h2>
        <p className="mt-0.5 mb-2 text-[13px] text-muted">
          Loop never stores your location.{" "}
          <Link href="/privacy" className="underline underline-offset-2">
            See what we keep and why
          </Link>
        </p>
        <DataControls token={token} businessName={brand.name} cardCount={Math.max(1, cardCount)} canLeave />
      </Panel>
    </CustomerShell>
  );
}

function CardFallback() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas" role="status" aria-label="Loading your card">
      <div className="h-44 rounded-b-[36px] bg-sunken" />
      <div className="mx-auto -mt-12 flex w-full max-w-md flex-col gap-4 px-5">
        <Skeleton className="h-96 rounded-[22px] bg-line" />
        <Skeleton className="h-24 rounded-3xl bg-line" />
      </div>
    </div>
  );
}
