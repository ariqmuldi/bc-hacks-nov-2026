import { BellRing, MapPinned, PiggyBank, WalletCards } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CustomerShell, LOOP_DESIGN, Panel } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Get the Loop app",
  description: "Find every local loyalty program near you, keep all your cards in one place and see what you've saved.",
};

// Read at build time. Leave it unset until the app is publicly available.
const STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL;

export default function GetTheAppPage() {
  return (
    <CustomerShell
      design={LOOP_DESIGN}
      header={
        <div>
          <p className="text-[13px] font-medium text-[var(--brand-label)]">The Loop app</p>
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-tight">Find more rewards near you</h1>
          <p className="mt-2 text-[17px] leading-snug text-[var(--brand-label)]">
            Every café, bakery and shop around you that gives stamps, in one place.
          </p>
        </div>
      }
    >
      <Panel className="flex flex-col gap-4">
        {STORE_URL ? (
          // An external store link, so a plain anchor rather than in-app navigation.
          <a
            href={STORE_URL}
            className="flex h-14 items-center justify-center rounded-2xl bg-ink px-5 text-[17px] font-medium text-white hover:bg-ink-2"
          >
            Download for iPhone
          </a>
        ) : (
          <div className="rounded-2xl border border-line bg-sunken px-4 py-3">
            <p className="text-[15px] font-medium text-ink">The iPhone app is in private testing</p>
            <p className="mt-0.5 text-sm text-muted">
              It isn&apos;t on the App Store yet. Your cards already work without it: just tap at the counter.
            </p>
          </div>
        )}
        <p className="text-[13px] text-muted">
          You never need the app to collect stamps or use a reward. It&apos;s there if you want more.
        </p>
      </Panel>

      <Panel>
        <h2 className="text-[15px] font-semibold text-ink">What the app adds</h2>
        <ul className="mt-4 flex flex-col gap-4">
          <Benefit icon={<MapPinned aria-hidden="true" />} title="Programs near you">
            A list and a map of nearby places on Loop, with what each one gives and how far along you are.
          </Benefit>
          <Benefit icon={<WalletCards aria-hidden="true" />} title="All your cards together">
            Join a new program in one tap and see which card is closest to a reward.
          </Benefit>
          <Benefit icon={<PiggyBank aria-hidden="true" />} title="What you've saved">
            A running total of the free coffees, pastries and haircuts you&apos;ve earned.
          </Benefit>
          <Benefit icon={<BellRing aria-hidden="true" />} title="A nudge when you're close by">
            If you turn it on, the app reminds you when you walk past a place where a reward is waiting. Your
            location stays on your phone.
          </Benefit>
        </ul>
      </Panel>

      <LinkButton href="/wallet" variant="secondary" size="lg">
        See the cards on this phone
      </LinkButton>
    </CustomerShell>
  );
}

function Benefit({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-ink [&_svg]:size-5">
        {icon}
      </span>
      <div>
        <p className="text-[15px] font-medium text-ink">{title}</p>
        <p className="text-sm leading-relaxed text-muted">{children}</p>
      </div>
    </li>
  );
}
