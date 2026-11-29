import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { appTapLink } from "@/components/customer/tap-copy";
import { getDb } from "@/lib/db/client";
import { getBaseUrl, getUserAgent, platformFromUserAgent, requestNow } from "@/lib/request";
import { loadTapKeyContext, toBrandView } from "@/lib/services/customer-view";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { TapClient } from "./_components/tap-client";

export const metadata: Metadata = {
  title: "Collect your stamp",
  robots: { index: false, follow: false },
};

export default function TapPage(props: PageProps<"/t/[key]">) {
  return (
    <Suspense fallback={<TapFallback />}>
      <Tap params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

function first(value: string | string[] | undefined): string | null {
  const single = Array.isArray(value) ? value[0] : value;
  return single ? single : null;
}

/**
 * Loading this page changes nothing: it only looks up whose tap key this is. The
 * stamp itself happens when the client component posts the claim, so link previews
 * and prefetchers can't use up a code or add a stamp.
 */
async function Tap({ params, searchParams }: Pick<PageProps<"/t/[key]">, "params" | "searchParams">) {
  await requestNow();
  const { key } = await params;
  const query = await searchParams;
  const db = await getDb();
  const found = await loadTapKeyContext(db, key);
  if (!found) notFound();

  const brand = await toBrandView(db, found);
  const platform = platformFromUserAgent(await getUserAgent());
  const proof = { k: first(query.k), e: first(query.e), c: first(query.c) };
  const hasOneTimeProof = Boolean(proof.k || (proof.e && proof.c));
  const appLink =
    platform === "desktop" ? null : appTapLink(`${await getBaseUrl()}/t/${encodeURIComponent(key)}`, hasOneTimeProof);

  return (
    <TapClient
      brand={brand}
      tapKey={key}
      proof={proof}
      platform={platform}
      wallets={{ apple: isAppleWalletConfigured(), google: isGoogleWalletConfigured() }}
      appLink={appLink}
    />
  );
}

function TapFallback() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas" role="status">
      <span className="relative flex size-14 items-center justify-center">
        <span className="absolute inset-0 animate-ring rounded-full bg-brand" />
        <span className="relative size-5 rounded-full bg-brand" />
      </span>
      <p className="text-lg font-medium text-ink-2">One moment…</p>
    </div>
  );
}
