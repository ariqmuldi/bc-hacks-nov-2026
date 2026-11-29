import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { DemoLoop } from "./_components/demo-loop";
import { WaitlistForm } from "./_components/waitlist-form";

export default function LandingPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Wordmark />
        <Link
          href="/sign-in"
          className="rounded-full px-3 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:bg-wash hover:text-ink"
        >
          Sign in
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center gap-10 px-5 pt-6 pb-16 sm:px-8 sm:pt-8">
        <section className="flex max-w-3xl flex-col items-center gap-5 text-center">
          <p className="rounded-full border border-line-strong px-3 py-1 font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
            A/B testing for short-form video
          </p>
          <h1 className="font-display text-[3.25rem] leading-[0.95] tracking-tight text-ink sm:text-7xl lg:text-[5.25rem]">
            Film it once.
            <br />
            <span className="italic">Test it twelve ways.</span>
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-ink-soft">
            You record. Trialcut writes the script, cuts the variants, posts them as Instagram trial
            reels and tells you which one to share with your followers.
          </p>
          <WaitlistForm />
        </section>

        <DemoLoop />
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 pb-8 text-center text-[13px] text-muted sm:px-8">
        Instagram only at launch. Built for creators who post most days.
      </footer>
    </div>
  );
}
