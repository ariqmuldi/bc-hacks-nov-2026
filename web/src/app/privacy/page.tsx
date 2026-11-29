import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CustomerShell, LOOP_DESIGN, Panel } from "@/components/customer/brand";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Loop stores about you, who can see it, and how to delete it.",
};

// Keep this page in step with the code. Each statement below describes what the app
// does today (see lib/db/schema.ts and lib/services/privacy.ts), not what it might do.
export default function PrivacyPage() {
  return (
    <CustomerShell
      design={LOOP_DESIGN}
      header={
        <div>
          <p className="text-[13px] font-medium text-[var(--brand-label)]">Loop</p>
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-tight">Your privacy, in plain words</h1>
          <p className="mt-2 text-[17px] leading-snug text-[var(--brand-label)]">
            A loyalty card should know your stamps, not your life.
          </p>
        </div>
      }
    >
      <Section title="You don't need an account">
        <p>
          A card works with no name, no phone number and no email. When you join, we create an anonymous wallet
          for your phone and remember it with a cookie, so the next tap finds your card.
        </p>
      </Section>

      <Section title="What we store">
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>Your cards: stamps, rewards, and when you joined.</li>
          <li>Your visits: the time of each stamp or redemption, and the order amount if staff entered one.</li>
          <li>Messages each business sent to your card.</li>
          <li>Anything you chose to add: a first name, a birthday (no year), a phone number or an email.</li>
          <li>The phones and browsers your cards are saved on.</li>
        </ul>
      </Section>

      <Section title="What a business can see">
        <p>
          Each business sees only its own customers: your card, your visits there, and the details you chose to
          share with it. It can&apos;t see your cards at other places. Across businesses, numbers are only ever
          shown added together, never per person.
        </p>
      </Section>

      <Section title="Location">
        <p>
          Loop&apos;s servers never store where you are. Cards in your wallet don&apos;t report your location to us.
          If you use the Loop app and turn on nearby alerts, your phone works out what&apos;s close by itself, and
          that stays on your phone.
        </p>
      </Section>

      <Section title="Messages">
        <p>
          You always get updates about your own card, like a new stamp or a reward that&apos;s ready. Offers are
          separate: a business can send a few a week at most, they are held back at night unless the business
          changes its quiet hours, and you can turn them off on your card page without losing your card.
        </p>
      </Section>

      <Section title="Seeing and deleting your data">
        <p>
          Open any of your cards and scroll to <strong>Your data</strong>. From there you can download everything
          we hold about you, leave a program, or delete your data. Deleting removes every card you have, at every
          business, along with its history, and takes you off those businesses&apos; customer lists. It can&apos;t be
          undone.
        </p>
        <p className="mt-3">
          <Link href="/wallet" className="font-medium text-ink underline underline-offset-4">
            Go to my cards
          </Link>
        </p>
      </Section>

      <Section title="What we don't do">
        <p>We don&apos;t sell your data, and we don&apos;t share it with advertisers.</p>
      </Section>

      <p className="px-1 text-[13px] leading-relaxed text-muted">
        Loop is a student project built for BC Hacks (November 2026). This page describes how the software behaves
        today. It has not been reviewed by a lawyer, and a business using Loop is responsible for its own customer
        communications.
      </p>
    </CustomerShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel>
      <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
      <div className="mt-2 text-[15px] leading-relaxed text-ink-2">{children}</div>
    </Panel>
  );
}
