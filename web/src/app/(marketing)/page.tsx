import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { demoLogin } from "@/app/(auth)/actions";
import { LogoMark } from "@/components/logo";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";
import { DashboardShowcase } from "./_components/dashboard-showcase";
import { IPhone } from "./_components/devices";

// The landing page. Every screen on it is the real product: the iOS app and the dashboard
// are captures, and the Wallet pass and lock screen are drawn at device size from the
// pass's own fields, colours and stamp strip (src/lib/wallet).

const STEPS = [
  { title: "Tap to join", body: "Their card lands in Apple Wallet or Google Wallet. No app, no sign-up." },
  { title: "Stamp every visit", body: "One tap at the counter. They watch the card fill up." },
  { title: "Bring them back", body: "Automatic nudges reach their lock screen when they drift away." },
];

const QUESTIONS = [
  {
    q: "Do my customers need an app?",
    a: "No. The card goes straight into Apple Wallet or Google Wallet with one tap. The Loop app is optional.",
  },
  {
    q: "How do customers collect stamps?",
    a: "Staff tap your tap key to their phone, or they scan the code on your counter.",
  },
  {
    q: "Will they feel spammed?",
    a: "No. At most two promotions a week, never during quiet hours, and anyone can turn offers off.",
  },
  {
    q: "How do I know it's working?",
    a: "Every promotion keeps a small holdout group that gets nothing, so the revenue you see is revenue you wouldn't have had.",
  },
  {
    q: "Can people cheat the stamps?",
    a: "Tap codes work once, cooldowns and daily limits stop repeats, and every manual change is logged.",
  },
];

const PHOTO_CREDITS = [
  { what: "Lock screen: Vancouver at Sunset", who: "Peter Graham", licence: "CC BY 2.0", href: "https://commons.wikimedia.org/wiki/File:Vancouver_at_Sunset.jpg" },
  { what: "Bubble tea", who: "Missvain (Sarah Stierch)", licence: "CC BY 4.0", href: "https://commons.wikimedia.org/wiki/File:Thai_Iced_Bubble_Tea_-_Sonoma_Pho_-_Stierch_-_2019.jpg" },
  { what: "Tsukemen", who: "City Foodsters", licence: "CC BY 2.0", href: "https://commons.wikimedia.org/wiki/File:Tsukemen_at_a_Tokyo_restaurant.jpg" },
  { what: "Latte art", who: "Kim Sanso", licence: "CC0", href: "https://commons.wikimedia.org/wiki/File:Latte_art_4.jpg" },
  { what: "Croissants", who: "Willis Lam", licence: "CC BY-SA 2.0", href: "https://commons.wikimedia.org/wiki/File:Arsicault_Bakery_croissants_(24690473276).jpg" },
  { what: "Gelato", who: "rawpixel", licence: "CC0", href: "https://commons.wikimedia.org/wiki/File:Gelato_ice_cream.jpg" },
  { what: "Bookshop", who: "Nick-D", licence: "CC BY-SA 4.0", href: "https://commons.wikimedia.org/wiki/File:Interior_of_Cantys_Bookshop_July_2022.jpg" },
  { what: "Dumplings", who: "Syced", licence: "CC0", href: "https://commons.wikimedia.org/wiki/File:Dumplings_at_Chinese_restaurant_in_Tokyo_Midtown_2.jpg" },
  { what: "Pizza slices", who: "Rhododendrites", licence: "CC BY-SA 4.0", href: "https://commons.wikimedia.org/wiki/File:Paulie_Gee%27s_Slice_Shop_(35386).jpg" },
  { what: "Tacos", who: "Evgeny Krivosheev", licence: "Public domain", href: "https://commons.wikimedia.org/wiki/File:Tacos_on_a_plate.jpg" },
  { what: "Sushi", who: "Joli Rumi", licence: "CC BY-SA 4.0", href: "https://commons.wikimedia.org/wiki/File:Sushi_platter,_Nikko,_Japan.jpg" },
];

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col bg-mist font-display text-graphite">
      <Header />
      <main className="flex-1">
        <Hero />
        <Steps />
        <section id="dashboard" className="scroll-mt-14 px-5 pt-24 sm:px-8 sm:pt-32">
          <Title title="Marketing that runs itself." muted="And shows what it earned." />
          <DashboardShowcase />
        </section>
        <AppSection />
        <Questions />
        <Close />
      </main>
      <Footer />
    </div>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] bg-mist/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto grid h-14 max-w-[1120px] grid-cols-[1fr_auto] items-center px-5 sm:px-8 md:grid-cols-[1fr_auto_1fr]">
        <Link href="/" aria-label="Loop home" className="flex items-center gap-2 justify-self-start text-[17px] font-semibold tracking-tight">
          <LogoMark className="size-6" />
          Loop
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-8 text-[13px] text-graphite/80 md:flex">
          <Link href="#how" className="hover:text-graphite">How it works</Link>
          <Link href="#dashboard" className="hover:text-graphite">Dashboard</Link>
          <Link href="#app" className="hover:text-graphite">For customers</Link>
          <Link href="#questions" className="hover:text-graphite">Questions</Link>
        </nav>
        <div className="flex items-center gap-5 justify-self-end">
          <Link href="/login" className="text-[13px] text-graphite/80 hover:text-graphite">
            Sign in
          </Link>
          <Link href="/signup" className="rounded-full bg-graphite px-4 py-1.5 text-[13px] font-medium text-white hover:bg-black">
            Start free
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="overflow-x-clip px-5 pt-16 sm:px-8 sm:pt-24">
      <div className="mx-auto max-w-[1120px] text-center">
        <h1 className="text-[34px] leading-[1.08] font-medium tracking-[-0.025em] text-balance sm:text-[52px] lg:text-[60px]">
          Your stamp card, in their Wallet.
          <span className="block text-balance text-slate">Your message, on their lock screen.</span>
        </h1>
        <Actions className="mt-9" />
      </div>
      <div className="mx-auto mt-16 flex max-w-[680px] items-start justify-center gap-[6%]">
        <IPhone
          src="/landing/wallet.webp"
          alt="The Library Café's stamp card open in Apple Wallet: 9 of 10 stamps, a free coffee as the reward, and a code to scan"
          sizes="(min-width: 768px) 290px, 44vw"
          className="w-[44%] max-w-[290px]"
          preload
        />
        <IPhone
          src="/landing/lock.webp"
          alt="An iPhone lock screen with a message from The Library Café: We miss you! Double stamps on your next visit this week."
          sizes="(min-width: 768px) 290px, 44vw"
          className="mt-[8%] w-[44%] max-w-[290px]"
          preload
        />
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section id="how" className="scroll-mt-14 px-5 pt-24 sm:px-8 sm:pt-32">
      <div className="mx-auto max-w-[1120px]">
        <Title title="From first visit" muted="to regular." />
        <ol className="mt-12 grid gap-10 sm:mt-14 sm:grid-cols-3 sm:gap-10">
          {STEPS.map((step, index) => (
            <li key={step.title} className="border-t border-black/10 pt-6">
              <p className="text-[15px] text-slate tabular-nums">0{index + 1}</p>
              <h3 className="mt-3 text-[24px] font-medium tracking-[-0.015em]">{step.title}</h3>
              <p className="mt-2 max-w-[30ch] text-[17px] leading-[1.5] text-slate-2">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function AppSection() {
  return (
    <section id="app" className="scroll-mt-14 overflow-x-clip px-5 pt-24 sm:px-8 sm:pt-32">
      <Title title="Found by people nearby." muted="In the free Loop app." />
      <p className="mt-6 text-center">
        <TextLink href="/app">Get the app</TextLink>
      </p>
      <div className="mx-auto mt-14 flex max-w-[900px] items-center justify-center gap-[3%] sm:mt-16">
        <IPhone
          src="/landing/app-near-you.webp"
          alt="Loop's list of places nearby, each with a photo and its reward, filtered by coffee, bubble tea and more"
          sizes="(min-width: 768px) 250px, 30vw"
          className="w-[30%] max-w-[250px]"
        />
        <IPhone
          src="/landing/app-discover.webp"
          alt="Loop's Discover screen: $32.50 saved, today's deals as photo cards, and a free coffee ready to use"
          sizes="(min-width: 768px) 290px, 34vw"
          className="w-[34%] max-w-[290px]"
        />
        <IPhone
          src="/landing/app-map.webp"
          alt="Loop's map, with a photo pin for every place nearby"
          sizes="(min-width: 768px) 250px, 30vw"
          className="w-[30%] max-w-[250px]"
        />
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section id="questions" className="scroll-mt-14 px-5 pt-24 sm:px-8 sm:pt-32">
      <div className="mx-auto grid max-w-[1120px] gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-16">
        <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.022em] sm:text-[44px]">Questions</h2>
        <div className="border-t border-black/10">
          {QUESTIONS.map((item) => (
            <details key={item.q} className="group border-b border-black/10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus aria-hidden="true" className="size-4 shrink-0 text-slate transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <p className="-mt-1 max-w-[56ch] pb-5 text-[16px] leading-[1.55] text-slate-2">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="px-5 pt-28 pb-24 text-center sm:px-8 sm:pt-36 sm:pb-32">
      <h2 className="text-[32px] leading-[1.1] font-medium tracking-[-0.022em] text-balance sm:text-[48px]">
        Your regulars are waiting.
        <span className="block text-slate">Live in about 15 minutes.</span>
      </h2>
      <Actions className="mt-9" />
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-black/[0.08] px-5 py-8 text-[12px] text-slate-2 sm:px-8">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="flex items-center gap-2">
          <LogoMark className="size-4" />
          Loop is a working name. Built for BC Hacks, November 2026.
        </p>
        <nav aria-label="Footer" className="flex gap-5">
          <Link href="/privacy" className="hover:text-graphite">Privacy</Link>
          <Link href="/wallet" className="hover:text-graphite">My cards</Link>
          <Link href="/login" className="hover:text-graphite">Business sign-in</Link>
        </nav>
      </div>
      <details className="mx-auto mt-4 max-w-[1120px]">
        <summary className="cursor-pointer list-none text-slate hover:text-graphite [&::-webkit-details-marker]:hidden">
          Photo credits
        </summary>
        <ul className="mt-2 grid gap-1 text-slate sm:grid-cols-2">
          {PHOTO_CREDITS.map((credit) => (
            <li key={credit.href}>
              <a href={credit.href} className="underline-offset-2 hover:underline">
                {credit.what}
              </a>
              , {credit.who}, {credit.licence}
            </li>
          ))}
        </ul>
      </details>
    </footer>
  );
}

function Title({ title, muted }: { title: string; muted: string }) {
  return (
    <h2 className="text-center text-[32px] leading-[1.1] font-medium tracking-[-0.022em] text-balance sm:text-[48px]">
      {title}
      <span className="block text-balance text-slate">{muted}</span>
    </h2>
  );
}

function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-x-7 gap-y-3", className)}>
      <Link
        href="/signup"
        className="inline-flex h-11 items-center rounded-full bg-graphite px-6 text-[15px] font-medium text-white shadow-[0_10px_24px_-10px_rgb(0_0_0/0.45)] transition-colors hover:bg-black"
      >
        Start free
      </Link>
      <form action={demoLogin}>
        <SubmitButton
          variant="ghost"
          pendingLabel="Opening the demo…"
          className="h-11 gap-0.5 rounded-full px-0 text-[15px] font-medium text-graphite hover:bg-transparent hover:underline"
        >
          Explore the demo café
          <ChevronRight aria-hidden="true" className="mt-px" />
        </SubmitButton>
      </form>
    </div>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-0.5 text-[17px] font-medium hover:underline">
      {children}
      <ChevronRight aria-hidden="true" className="mt-px size-4" />
    </Link>
  );
}
