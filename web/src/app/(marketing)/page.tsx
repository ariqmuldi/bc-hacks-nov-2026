import {
  ArrowRight,
  BellRing,
  ChartColumn,
  FlaskConical,
  Nfc,
  Palette,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { demoLogin } from "@/app/(auth)/actions";
import { Logo } from "@/components/logo";
import { LockScreenPreview, PhoneFrame } from "@/components/phone";
import { LinkButton } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { WalletCard } from "@/components/wallet-card";
import type { CardDesign } from "@/lib/db/json-types";

const cafe: CardDesign = {
  backgroundColor: "#1F3A2E",
  foregroundColor: "#FFFFFF",
  labelColor: "#B9D1C4",
  accentColor: "#E8B04A",
  stampIcon: "cup",
  logoText: "LC",
  logoDataUrl: null,
  heroDataUrl: null,
  programName: "Coffee card",
  rewardLine: "Buy 9, get your 10th coffee free",
};

const tea: CardDesign = {
  ...cafe,
  backgroundColor: "#3B2A63",
  labelColor: "#CBBEEA",
  accentColor: "#FFB3D1",
  logoText: "TT",
  programName: "Tea card",
  rewardLine: "Buy 7, your 8th tea is on us",
};

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <Link href="#how" className="hidden rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-sunken sm:block">
            How it works
          </Link>
          <Link href="/app" className="hidden rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-sunken sm:block">
            Get the app
          </Link>
          <Link href="/login" className="rounded-lg px-3 py-2 text-sm text-ink-2 hover:bg-sunken">
            Sign in
          </Link>
          <LinkButton href="/signup" size="sm">
            Start free
          </LinkButton>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-8 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pt-16 lg:pb-24">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[13px] text-ink-2">
              <WalletCards className="size-4 text-brand" aria-hidden="true" />
              Works with Apple Wallet and Google Wallet
            </p>
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-ink sm:text-5xl lg:text-6xl">
              The stamp card your customers can&apos;t lose.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
              One tap at the counter puts your loyalty card in their phone&apos;s wallet. No app, no sign-up. Then
              reach them on their lock screen when it counts, and see the revenue it brings back.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <LinkButton href="/signup" size="lg" variant="brand">
                Create your card
                <ArrowRight aria-hidden="true" />
              </LinkButton>
              <form action={demoLogin}>
                <SubmitButton size="lg" variant="secondary" pendingLabel="Opening the demo…">
                  Explore the demo café
                </SubmitButton>
              </form>
            </div>
            <p className="mt-4 text-[13px] text-muted">Live in about 15 minutes. Free for customers, always.</p>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div className="absolute -top-6 -left-2 w-[62%] -rotate-6 opacity-95 sm:-left-8">
              <WalletCard
                design={tea}
                businessName="Tidewater Tea Bar"
                stamps={3}
                stampsRequired={8}
                rewardTitle="Free bubble tea"
              />
            </div>
            <div className="relative ml-auto w-[78%] rotate-3">
              <WalletCard
                design={cafe}
                businessName="The Library Café"
                stamps={9}
                stampsRequired={10}
                rewardTitle="Free coffee"
                message="9/10. Just 1 more for your free coffee."
              />
            </div>
            <div className="relative -mt-10 mr-auto w-[86%] animate-rise rounded-2xl border border-line bg-surface p-3 shadow-pop">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-md bg-ink text-white">
                  <WalletCards className="size-3.5" aria-hidden="true" />
                </span>
                <p className="flex-1 text-[13px] font-semibold">The Library Café</p>
                <p className="text-xs text-muted">now</p>
              </div>
              <p className="mt-1 text-sm text-ink-2">We miss you! Double stamps on your next visit this week.</p>
            </div>
          </div>
        </section>

        <section id="how" className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="max-w-2xl text-3xl font-semibold tracking-tight">A loop that keeps bringing people back</h2>
            <ol className="mt-10 grid gap-6 md:grid-cols-3">
              <Step
                number="1"
                icon={<Nfc aria-hidden="true" />}
                title="Tap to join"
                body="Staff tap your tap key to the customer's phone, or the customer scans the code on the counter. The card lands in their wallet with the first stamp already on it."
              />
              <Step
                number="2"
                icon={<BellRing aria-hidden="true" />}
                title="Reach the lock screen"
                body="Win-back, one-more-for-free and reward-ready messages go out on their own, inside weekly limits and quiet hours, so nobody feels spammed."
              />
              <Step
                number="3"
                icon={<Smartphone aria-hidden="true" />}
                title="Grow through the app"
                body="Every card points to the Loop app, where customers find other local programs nearby. More cards means more reach for every business on the network."
              />
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div>
              <h2 className="max-w-xl text-3xl font-semibold tracking-tight">Everything a paper card can&apos;t do</h2>
              <ul className="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2">
                <Feature
                  icon={<ChartColumn aria-hidden="true" />}
                  title="Know your regulars"
                  body="See who's new, who's a regular, who's at risk and what each visit is worth."
                />
                <Feature
                  icon={<FlaskConical aria-hidden="true" />}
                  title="Honest ROI"
                  body="Every campaign keeps a holdout group, so the revenue we show is revenue you wouldn't have had."
                />
                <Feature
                  icon={<Palette aria-hidden="true" />}
                  title="Your card, your colors"
                  body="Design the card from your logo and preview it in Apple Wallet and Google Wallet before it ships."
                />
                <Feature
                  icon={<ScanLine aria-hidden="true" />}
                  title="One motion at the counter"
                  body="A tap for the customer. Staff mode handles group orders, redemptions and a quick undo."
                />
                <Feature
                  icon={<ShieldCheck aria-hidden="true" />}
                  title="Harder to fake than a stamp"
                  body="One-time tap codes, cooldowns, daily limits and a log of every manual change."
                />
                <Feature
                  icon={<Sparkles aria-hidden="true" />}
                  title="An assistant that does the marketing"
                  body="Plain-language insights and ready-to-send campaigns, always inside your limits."
                />
              </ul>
            </div>
            <PhoneFrame>
              <LockScreenPreview title="The Library Café" body="Your free coffee is ready. Grab it anytime." />
            </PhoneFrame>
          </div>
        </section>

        <section className="bg-ink">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-14 sm:px-8">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight text-white">Run a café, bakery or barbershop?</h2>
              <p className="mt-2 max-w-xl text-white/70">
                Pick a template, upload your logo and print the counter poster. You can be issuing cards today.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <LinkButton href="/signup" size="lg" variant="brand">
                Start free
              </LinkButton>
              <LinkButton
                href="/app"
                size="lg"
                className="border border-white/25 bg-transparent text-white hover:bg-white/10"
                variant="ghost"
              >
                <Store aria-hidden="true" />
                Find rewards near you
              </LinkButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-[13px] text-muted sm:px-8">
        <p>Loop is a working name. Built for BC Hacks, November 2026.</p>
        <nav aria-label="Footer" className="flex gap-4">
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <Link href="/wallet" className="hover:text-ink">
            My cards
          </Link>
          <Link href="/login" className="hover:text-ink">
            Business sign-in
          </Link>
        </nav>
      </footer>
    </div>
  );
}

function Step({ number, icon, title, body }: { number: string; icon: ReactNode; title: string; body: string }) {
  return (
    <li className="rounded-2xl border border-line bg-canvas p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-ink text-white [&_svg]:size-5">
          {icon}
        </span>
        <span className="text-sm font-semibold text-faint">Step {number}</span>
      </div>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{body}</p>
    </li>
  );
}

function Feature({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink [&_svg]:size-[18px]">
        {icon}
      </span>
      <div>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <p className="mt-0.5 text-sm leading-relaxed text-muted">{body}</p>
      </div>
    </li>
  );
}
