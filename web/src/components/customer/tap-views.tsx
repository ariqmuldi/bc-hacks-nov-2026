"use client";

import { Check, ChevronRight, CircleAlert, Clock, Gift, PartyPopper, Sparkles, Store, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { WalletCard } from "@/components/wallet-card";
import { cn } from "@/lib/cn";
import { lowerFirst } from "@/lib/format";
import { BrandMark, CustomerShell, Panel, brandVars } from "./brand";
import {
  REDEMPTION_LIVE_MS,
  errorCopy,
  formatElapsed,
  inviteDetail,
  inviteHeadline,
  joinRescue,
  newestStampIndex,
  pickSecondaryPrompt,
  progressLine,
  stampHeadline,
} from "./tap-copy";
import type { BrandView, CardView, DevicePlatform, InviteOffer, TapState, WalletSupport } from "./types";
import { WalletButtons } from "./wallet-buttons";

type Shared = { brand: BrandView; platform: DevicePlatform; wallets: WalletSupport };

function BrandLine({ brand }: { brand: BrandView }) {
  return (
    <div className="flex items-center gap-3">
      <BrandMark design={brand.design} name={brand.name} className="size-11 text-base" />
      <p className="text-[15px] font-semibold">{brand.name}</p>
    </div>
  );
}

function CardVisual({ brand, card, highlight }: { brand: BrandView; card: CardView; highlight?: number | null }) {
  return (
    <WalletCard
      design={brand.design}
      businessName={brand.name}
      stamps={card.stamps}
      stampsRequired={card.stampsRequired}
      rewardTitle={card.rewardTitle}
      rewardsAvailable={card.rewards.length}
      message={card.message}
      highlightStamp={highlight ?? null}
      className="animate-rise"
    />
  );
}

/** The one follow-up after a tap (TAP-09), plus a quiet link to the full card. */
function AfterTap({ card, platform, wallets }: { card: CardView } & Omit<Shared, "brand">) {
  const prompt = pickSecondaryPrompt(card, platform, wallets);
  return (
    <div className="flex flex-col gap-3">
      {prompt === "apple_wallet" || prompt === "google_wallet" ? (
        <WalletButtons accessToken={card.accessToken} platform={platform} wallets={wallets} />
      ) : prompt === "backup" ? (
        <NextStepLink
          href={`/c/${card.accessToken}#backup`}
          icon={<Sparkles aria-hidden="true" />}
          title="Back up your card"
          body="Add a phone number or email so the team can find your card if you switch phones."
        />
      ) : (
        <NextStepLink
          href="/app"
          icon={<Store aria-hidden="true" />}
          title="Find more rewards near you"
          body="See every local program in the Loop app."
        />
      )}
      <Link
        href={`/c/${card.accessToken}`}
        className="self-center text-sm font-medium text-ink-2 underline underline-offset-4"
      >
        Open my card
      </Link>
    </div>
  );
}

function NextStepLink({ href, icon, title, body }: { href: string; icon: ReactNode; title: string; body: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-3xl border border-line bg-surface p-4 shadow-card transition-colors hover:bg-sunken"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-sunken text-ink-2 [&_svg]:size-5">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{title}</span>
        <span className="block text-[13px] text-muted">{body}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
    </Link>
  );
}

export function ClaimingView({ brand }: { brand: BrandView }) {
  return (
    <CustomerShell
      design={brand.design}
      bare
      header={
        <div className="flex flex-col gap-6">
          <BrandLine brand={brand} />
          <div className="flex items-center gap-4">
            <span className="relative flex size-12 items-center justify-center">
              <span className="absolute inset-0 animate-ring rounded-full bg-[var(--brand-accent)]" />
              <span className="relative size-4 rounded-full bg-[var(--brand-accent)]" />
            </span>
            <p role="status" className="text-2xl font-semibold tracking-tight">
              One moment…
            </p>
          </div>
        </div>
      }
    >
      <div aria-hidden="true" className="h-56 animate-pulse rounded-[22px] bg-sunken" />
    </CustomerShell>
  );
}

export function JoinHeader({ brand }: { brand: BrandView }) {
  return (
    <div className="flex flex-col gap-5">
      <BrandLine brand={brand} />
      <div>
        {/* "Join" reads right whether or not the name starts with "The". */}
        <h1 className="text-[32px] leading-[1.1] font-semibold tracking-tight">Join {brand.name} rewards</h1>
        <p className="mt-2 text-[17px] leading-snug text-[var(--brand-label)]">{brand.rewardLine}</p>
      </div>
    </div>
  );
}

/**
 * What a new member's card will look like, with the welcome stamp already on it, plus
 * a friend's bonus when they're joining through an invite.
 */
export function JoinPreview({ brand, invite = null }: { brand: BrandView; invite?: InviteOffer | null }) {
  const stamps = invite ? invite.startStamps : brand.welcomeStamps;
  const progress = progressLine(stamps, brand.stampsRequired, brand.rewardTitle, 0);
  let message = brand.rewardLine;
  if (invite && invite.bonusStamps > 0) message = `Your friend's bonus is already on it. ${progress}.`;
  else if (stamps > 0) message = `Your first stamp is already on it. ${progress}.`;
  return (
    <WalletCard
      design={brand.design}
      businessName={brand.name}
      stamps={stamps}
      stampsRequired={brand.stampsRequired}
      rewardTitle={brand.rewardTitle}
      message={message}
      className="animate-rise"
    />
  );
}

/** "Maya invited you": shown above the join form when a friend's invite applies. */
export function InviteBanner({ brand, invite }: { brand: BrandView; invite: InviteOffer }) {
  return (
    <Panel className="flex items-start gap-3 border-brand/30 bg-brand-soft py-4">
      <UserPlus className="mt-0.5 size-5 shrink-0 text-brand-ink" aria-hidden="true" />
      <div>
        <p className="text-[15px] font-semibold text-ink">{inviteHeadline(invite.inviterName)}</p>
        <p className="text-sm text-ink-2">{inviteDetail(invite.startStamps, invite.bonusStamps, brand.welcomeStamps)}</p>
      </div>
    </Panel>
  );
}

type ChooseProps = { brand: BrandView; card: CardView; busy: boolean; onChoose: (action: "redeem" | "stamp") => void };

export function ChooseView({ brand, card, busy, onChoose }: ChooseProps) {
  const reward = card.rewards[0];
  const title = reward?.title ?? card.rewardTitle;
  return (
    <CustomerShell
      design={brand.design}
      bare
      header={
        <div className="flex flex-col gap-5">
          <BrandLine brand={brand} />
          <div>
            <p className="flex items-center gap-2 text-[15px] font-medium text-[var(--brand-label)]">
              <Gift className="size-4" aria-hidden="true" />
              {card.rewards.length > 1 ? `${card.rewards.length} rewards waiting` : "Reward waiting"}
            </p>
            <h1 className="mt-1 text-[32px] leading-[1.1] font-semibold tracking-tight">
              Use your {lowerFirst(title)} now?
            </h1>
          </div>
        </div>
      }
    >
      <Panel className="flex flex-col gap-3">
        <Button variant="brand" size="lg" className="h-14 w-full text-[17px]" disabled={busy} onClick={() => onChoose("redeem")}>
          Use it now
        </Button>
        <Button variant="secondary" size="lg" className="h-14 w-full text-[17px]" disabled={busy} onClick={() => onChoose("stamp")}>
          Save it for later
        </Button>
        <p className="text-center text-[13px] text-muted">
          Saving it adds today&apos;s stamp instead. Your reward stays on your card.
        </p>
      </Panel>
      <CardVisual brand={brand} card={card} />
    </CustomerShell>
  );
}

export function StampedView({ brand, platform, wallets, state }: Shared & { state: Extract<TapState, { status: "stamped" }> }) {
  const { card } = state;
  const earnedReward = state.rewardsEarned > 0;
  return (
    <CustomerShell
      design={brand.design}
      header={
        <div className="flex flex-col gap-5">
          <BrandLine brand={brand} />
          <div aria-live="polite">
            <h1 className="animate-pop text-6xl leading-none font-semibold tracking-tight">
              {earnedReward ? `${card.rewardTitle}!` : stampHeadline(state.earned)}
            </h1>
            <p className="mt-3 text-[19px] leading-snug text-[var(--brand-label)]">
              {earnedReward
                ? `${stampHeadline(state.earned)} filled your card.`
                : `${card.stamps} of ${card.stampsRequired} · ${progressLine(card.stamps, card.stampsRequired, card.rewardTitle, card.rewards.length)}`}
            </p>
          </div>
        </div>
      }
    >
      <CardVisual brand={brand} card={card} highlight={newestStampIndex(card.stamps)} />

      {platform === "ios" && card.inAppleWallet ? (
        <p className="px-1 text-center text-sm text-muted">
          Your card in Apple Wallet updates by itself, usually within a few seconds.
        </p>
      ) : null}

      {earnedReward ? (
        <Panel className="flex items-start gap-3 border-good/30 bg-good-soft">
          <PartyPopper className="mt-0.5 size-6 shrink-0 text-good" aria-hidden="true" />
          <div>
            <p className="text-[15px] font-semibold text-ink">You earned a {lowerFirst(card.rewardTitle)}</p>
            <p className="text-sm text-ink-2">Tap as usual on your next visit and choose to use it.</p>
          </div>
        </Panel>
      ) : null}

      {state.offerTitle && state.bonusStamps > 0 ? (
        <Panel className="flex items-center gap-3 py-4">
          <Sparkles className="size-5 shrink-0 text-brand" aria-hidden="true" />
          <p className="text-sm text-ink-2">
            <span className="font-semibold text-ink">{state.offerTitle}:</span> {stampHeadline(state.bonusStamps).slice(1)}{" "}
            extra this visit.
          </p>
        </Panel>
      ) : null}

      {state.perk ? (
        <Panel className="border-brand/30 bg-brand-soft">
          <p className="text-xs font-semibold tracking-wider text-brand-ink uppercase">Show this to staff</p>
          <p className="mt-1 text-lg font-semibold text-ink">{state.perk.title}</p>
          {state.perk.description ? <p className="text-sm text-ink-2">{state.perk.description}</p> : null}
        </Panel>
      ) : null}

      {state.limitedByDailyMax ? (
        <p className="px-1 text-[13px] text-muted">
          This card reached its daily maximum, so some stamps from this visit weren&apos;t added.
        </p>
      ) : null}

      <AfterTap card={card} platform={platform} wallets={wallets} />
    </CustomerShell>
  );
}

export function JoinedView({
  brand,
  platform,
  wallets,
  card,
  returning = false,
}: Shared & { card: CardView; returning?: boolean }) {
  const hasWallet = pickSecondaryPrompt(card, platform, wallets).endsWith("_wallet");
  return (
    <CustomerShell
      design={brand.design}
      header={
        <div className="flex flex-col gap-5">
          <BrandLine brand={brand} />
          <div aria-live="polite">
            <h1 className="animate-pop text-5xl leading-none font-semibold tracking-tight">
              {returning ? "Welcome back!" : "You\u2019re in!"}
            </h1>
            <p className="mt-3 text-[19px] leading-snug text-[var(--brand-label)]">
              {card.stamps > 0
                ? `${card.stamps} of ${card.stampsRequired} already. ${progressLine(card.stamps, card.stampsRequired, card.rewardTitle, 0)}.`
                : brand.rewardLine}
            </p>
          </div>
        </div>
      }
    >
      <CardVisual brand={brand} card={card} highlight={newestStampIndex(card.stamps)} />
      {hasWallet ? null : (
        <Panel className="py-4">
          <p className="text-[15px] font-medium text-ink">Your card is saved on this phone</p>
          <p className="mt-0.5 text-sm text-muted">
            Tap at the counter on every visit and it updates by itself. Open it anytime from the link below.
          </p>
        </Panel>
      )}
      <AfterTap card={card} platform={platform} wallets={wallets} />
      {/* Someone who joined straight from the scan never saw the join screen, so what it
          told them is said here instead. */}
      <p className="px-1 text-center text-[13px] leading-relaxed text-muted">
        No app or account needed.{" "}
        {card.marketingOptIn ? null : `Offers from ${brand.name} are off unless you turn them on from your card. `}
        <Link href="/privacy" className="underline underline-offset-2">
          How we handle your data
        </Link>
      </p>
    </CustomerShell>
  );
}

function useElapsed(initialMs: number): number {
  const [elapsed, setElapsed] = useState(initialMs);
  useEffect(() => {
    const startedAt = performance.now();
    const timer = setInterval(() => setElapsed(initialMs + performance.now() - startedAt), 1000);
    return () => clearInterval(timer);
  }, [initialMs]);
  return elapsed;
}

function useClock(): string | null {
  const [clock, setClock] = useState<string | null>(null);
  useEffect(() => {
    const format = new Intl.DateTimeFormat("en-CA", { hour: "numeric", minute: "2-digit", second: "2-digit" });
    const tick = () => setClock(format.format(new Date()));
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return clock;
}

/**
 * The redemption confirmation staff glance at (TAP-08). The moving background, the
 * running clock and the "redeemed N seconds ago" counter can't be reproduced by a
 * screenshot, and after five minutes the screen visibly expires.
 */
export function RedeemedView({ brand, state }: { brand: BrandView; state: Extract<TapState, { status: "redeemed" }> }) {
  const elapsed = useElapsed(state.redeemedAgoMs);
  const clock = useClock();
  const live = elapsed < REDEMPTION_LIVE_MS;
  return (
    <div
      style={brandVars(brand.design)}
      className={cn(
        "relative flex min-h-dvh flex-col items-center justify-between overflow-hidden px-6 py-10 text-center",
        live ? "bg-[var(--brand-bg)] text-[var(--brand-fg)]" : "bg-sunken text-muted",
      )}
    >
      {live ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-sweep bg-[linear-gradient(110deg,transparent_25%,var(--brand-accent)_50%,transparent_75%)] bg-[length:200%_100%] opacity-25"
        />
      ) : null}

      <p className="relative text-[15px] font-semibold">{brand.name}</p>

      <div className="relative flex flex-col items-center gap-5" aria-live="polite">
        <span className="relative flex size-28 items-center justify-center">
          {live ? <span className="absolute inset-0 animate-ring rounded-full bg-[var(--brand-accent)]" /> : null}
          <span
            className={cn(
              "relative flex size-24 animate-pop items-center justify-center rounded-full",
              live ? "bg-[var(--brand-accent)] text-[var(--brand-bg)]" : "bg-line-strong text-surface",
            )}
          >
            <Check className="size-12" strokeWidth={3} aria-hidden="true" />
          </span>
        </span>
        <div>
          <p className={cn("text-sm font-semibold tracking-[0.18em] uppercase", live && "text-[var(--brand-label)]")}>
            {live ? "Redeemed" : "Expired confirmation"}
          </p>
          <h1 className="mt-1 text-5xl leading-[1.05] font-semibold tracking-tight">{state.rewardTitle}</h1>
        </div>
        <div>
          <p className="font-mono text-4xl font-semibold tabular-nums">{clock ?? "–:––:––"}</p>
          <p className={cn("mt-1 text-[17px]", live && "text-[var(--brand-label)]")}>
            {live ? `Redeemed ${formatElapsed(elapsed)}` : "This was redeemed earlier and can't be used again."}
          </p>
        </div>
        <p className="rounded-full border border-current/30 px-4 py-1.5 font-mono text-lg tracking-[0.2em]">{state.code}</p>
      </div>

      <div className="relative flex flex-col items-center gap-3">
        <p className="text-[17px] font-medium">{live ? "Show this screen to staff" : "Tap again to use another reward"}</p>
        <Link href={`/c/${state.card.accessToken}`} className="text-sm underline underline-offset-4 opacity-80">
          Open my card · {state.card.stamps} of {state.card.stampsRequired} stamps
        </Link>
      </div>
    </div>
  );
}

export function ErrorView({
  brand,
  platform,
  wallets,
  state,
}: Shared & { state: Extract<TapState, { status: "error" }> }) {
  const copy = errorCopy(state.reason, { businessName: brand.name, retryAfterSeconds: state.retryAfterSeconds });
  const Icon = copy.tone === "wait" ? Clock : CircleAlert;
  const card = state.card;
  // Whatever went wrong with this tap, a member whose pass isn't in their wallet yet can still add it.
  const offerWallet =
    card !== null && state.reason !== "blocked" && pickSecondaryPrompt(card, platform, wallets).endsWith("_wallet");
  // Someone without a card needn't walk back to the counter display: the poster sign-up gives them one.
  const offerJoin = card === null && brand.live && joinRescue(state.reason);
  return (
    <CustomerShell
      design={brand.design}
      header={
        <div className="flex flex-col gap-5">
          <BrandLine brand={brand} />
          <div role="alert">
            <Icon className="size-9 text-[var(--brand-accent)]" aria-hidden="true" />
            <h1 className="mt-3 text-[30px] leading-[1.1] font-semibold tracking-tight">{copy.title}</h1>
            <p className="mt-2 text-[17px] leading-snug text-[var(--brand-label)]">{copy.body}</p>
          </div>
        </div>
      }
    >
      {card ? <CardVisual brand={brand} card={card} /> : null}
      {card && offerWallet ? <WalletButtons accessToken={card.accessToken} platform={platform} wallets={wallets} /> : null}
      {offerJoin ? (
        <LinkButton href={`/j/${brand.slug}`} variant="brand" size="lg" className="h-14 w-full text-[17px]">
          Get my card
        </LinkButton>
      ) : null}
      {copy.staffHint ? (
        <Panel className="py-4">
          <p className="text-xs font-semibold tracking-wider text-muted uppercase">For staff</p>
          <p className="mt-1 text-[15px] text-ink-2">{copy.staffHint}</p>
        </Panel>
      ) : null}
      <Link
        href={card ? `/c/${card.accessToken}` : "/wallet"}
        className="self-center text-sm font-medium text-ink-2 underline underline-offset-4"
      >
        {card ? "Open my card" : "See my cards"}
      </Link>
    </CustomerShell>
  );
}
