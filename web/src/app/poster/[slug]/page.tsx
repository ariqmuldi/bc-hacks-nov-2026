import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BrandMark, brandVars } from "@/components/customer/brand";
import { LogoMark } from "@/components/logo";
import { QrCode } from "@/components/qr-code";
import { StampIcon } from "@/components/stamp-icon";
import { LinkButton } from "@/components/ui/button";
import { getDb } from "@/lib/db/client";
import { getBaseUrl, requestNow } from "@/lib/request";
import { loadContextBySlug } from "@/lib/services/cards";
import { toBrandView } from "@/lib/services/customer-view";
import { PrintButton } from "./_components/print-button";

export const metadata: Metadata = {
  title: "Counter poster",
  robots: { index: false, follow: false },
};

export default function PosterPage(props: PageProps<"/poster/[slug]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" role="status" aria-label="Loading the poster" />}>
      <Poster params={props.params} />
    </Suspense>
  );
}

const STEPS = [
  { title: "Scan", body: "Point your phone's camera at the code." },
  { title: "Add", body: "Save the card. No app, no sign-up." },
  { title: "Tap", body: "Tap your phone at the counter on every visit." },
];

/**
 * A printable counter poster (TAP-05). Its code lets customers join; collecting a
 * stamp still takes a tap at the counter, so a photo of the poster can't earn stamps.
 */
async function Poster({ params }: Pick<PageProps<"/poster/[slug]">, "params">) {
  await requestNow();
  const { slug } = await params;
  const db = await getDb();
  const ctx = await loadContextBySlug(db, slug);
  if (!ctx) notFound();
  const brand = await toBrandView(db, ctx);
  const joinUrl = `${await getBaseUrl()}/j/${encodeURIComponent(slug)}`;
  const isLocal = /\/\/(localhost|127\.|\[::1\])/.test(joinUrl);

  return (
    <div className="flex min-h-dvh flex-col items-center gap-6 bg-canvas px-4 py-8 print:block print:bg-white print:p-0">
      <div className="no-print flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Counter poster</h1>
          <p className="text-sm text-muted">Print it on A4 or Letter and stand it by the till.</p>
        </div>
        <div className="flex gap-2">
          <LinkButton href="/dashboard/tap-keys" variant="secondary" size="lg">
            Back to dashboard
          </LinkButton>
          <PrintButton />
        </div>
      </div>

      {isLocal ? (
        <p className="no-print w-full max-w-[210mm] rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          This code points at {joinUrl}, which only works on this computer. Set APP_URL to your public address
          before printing, so customers&apos; phones can open it.
        </p>
      ) : null}

      <article
        style={brandVars(brand.design)}
        className="flex aspect-[210/297] w-full max-w-[210mm] flex-col overflow-hidden rounded-[28px] bg-white shadow-pop print:max-w-none print:rounded-none print:shadow-none"
      >
        <header className="flex flex-col gap-[4%] bg-[var(--brand-bg)] px-[8%] pt-[8%] pb-[7%] text-[var(--brand-fg)] [print-color-adjust:exact]">
          <div className="flex items-center gap-4">
            <BrandMark design={brand.design} name={brand.name} className="size-16 text-xl" />
            <p className="text-2xl font-semibold sm:text-3xl">{brand.name}</p>
          </div>
          <div>
            <p className="text-4xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">
              Collect stamps on your phone
            </p>
            <p className="mt-3 text-xl text-[var(--brand-label)] sm:text-2xl">{brand.rewardLine}</p>
          </div>
          <ul aria-hidden="true" className="flex flex-wrap gap-2">
            {Array.from({ length: Math.min(brand.stampsRequired, 12) }, (_, index) => (
              <li
                key={index}
                className={
                  index < Math.max(1, brand.welcomeStamps)
                    ? "flex size-9 items-center justify-center rounded-full bg-[var(--brand-accent)] text-[var(--brand-bg)] sm:size-11"
                    : "flex size-9 items-center justify-center rounded-full border-2 border-dashed border-[var(--brand-label)] text-[var(--brand-label)] sm:size-11"
                }
              >
                <StampIcon name={brand.design.stampIcon} className="size-1/2" />
              </li>
            ))}
          </ul>
        </header>

        <div className="flex flex-1 flex-col items-center justify-between gap-[4%] px-[8%] py-[6%] text-ink">
          <div className="flex w-full flex-1 flex-col items-center justify-center gap-4">
            <div className="w-[46%] min-w-40 rounded-3xl border-2 border-ink p-3">
              <QrCode value={joinUrl} label={`Scan to get your ${brand.name} card`} margin={1} />
            </div>
            <p className="text-center text-lg font-medium sm:text-2xl">Scan to get your card</p>
          </div>

          <ol className="grid w-full grid-cols-3 gap-4">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex flex-col gap-1">
                <span className="flex size-9 items-center justify-center rounded-full bg-ink text-base font-semibold text-white [print-color-adjust:exact]">
                  {index + 1}
                </span>
                <p className="text-base font-semibold sm:text-xl">{step.title}</p>
                <p className="text-xs leading-snug text-muted sm:text-sm">{step.body}</p>
              </li>
            ))}
          </ol>

          <p className="flex items-center gap-2 text-xs text-muted sm:text-sm">
            <LogoMark className="size-5" />
            Powered by Loop · Your first stamp is on us
          </p>
        </div>
      </article>
    </div>
  );
}
