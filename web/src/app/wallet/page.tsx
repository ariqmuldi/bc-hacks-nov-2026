import { Gift, Nfc, QrCode as QrIcon, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { CustomerShell, LOOP_DESIGN, Panel } from "@/components/customer/brand";
import { progressLine } from "@/components/customer/tap-copy";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";
import { WalletCard } from "@/components/wallet-card";
import { readDeviceToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { requestNow } from "@/lib/request";
import { consumerForDeviceToken } from "@/lib/services/cards";
import { walletEntries } from "@/lib/services/customer-view";

export const metadata: Metadata = { title: "My cards", robots: { index: false, follow: false } };

export default function WalletPage(props: PageProps<"/wallet">) {
  return (
    <CustomerShell
      design={LOOP_DESIGN}
      header={
        <div>
          <p className="text-[13px] font-medium text-[var(--brand-label)]">Loop</p>
          <h1 className="text-3xl font-semibold tracking-tight">My cards</h1>
          <p className="mt-1 text-[15px] text-[var(--brand-label)]">Every loyalty card saved on this phone.</p>
        </div>
      }
    >
      <Suspense
        fallback={
          <div role="status" aria-label="Loading your cards" className="flex flex-col gap-4">
            <Skeleton className="h-56 rounded-[22px] bg-line" />
            <Skeleton className="h-56 rounded-[22px] bg-line" />
          </div>
        }
      >
        <Cards searchParams={props.searchParams} />
      </Suspense>
    </CustomerShell>
  );
}

async function Cards({ searchParams }: Pick<PageProps<"/wallet">, "searchParams">) {
  const now = await requestNow();
  const query = await searchParams;
  const db = await getDb();
  const consumer = await consumerForDeviceToken(db, await readDeviceToken());
  const entries = consumer ? await walletEntries(db, consumer.consumerId, now) : [];
  const deleted = query.deleted === "1";

  return (
    <>
      {deleted ? (
        <FormMessage tone="success">
          Your data has been deleted. Businesses no longer have you on their lists, and this phone has forgotten your cards.
        </FormMessage>
      ) : null}

      {entries.length === 0 ? (
        <Panel className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">No cards on this phone yet</h2>
            <p className="mt-1 text-[15px] text-ink-2">Getting one takes a few seconds, with no app and no sign-up.</p>
          </div>
          <ol className="flex flex-col gap-3">
            <Step icon={<Nfc aria-hidden="true" />} title="Tap at the counter">
              At a café or shop that uses Loop, staff tap their tap key to your phone.
            </Step>
            <Step icon={<QrIcon aria-hidden="true" />} title="Or scan the counter code">
              Point your camera at the Loop poster by the till.
            </Step>
            <Step icon={<Gift aria-hidden="true" />} title="Collect stamps every visit">
              Your card shows up here and fills up as you go.
            </Step>
          </ol>
          <LinkButton href="/app" variant="secondary" size="lg">
            <Store aria-hidden="true" />
            Find places near you
          </LinkButton>
        </Panel>
      ) : (
        <>
          <ul className="flex flex-col gap-5">
            {entries.map(({ brand, card }) => (
              <li key={card.id}>
                <Link
                  href={`/c/${card.accessToken}`}
                  aria-label={`${brand.name}: ${card.stamps} of ${card.stampsRequired} stamps`}
                  className="block rounded-[22px] transition-transform active:scale-[0.99]"
                >
                  <WalletCard
                    design={brand.design}
                    businessName={brand.name}
                    stamps={card.stamps}
                    stampsRequired={card.stampsRequired}
                    rewardTitle={card.rewardTitle}
                    rewardsAvailable={card.rewards.length}
                    message={
                      card.message ??
                      progressLine(card.stamps, card.stampsRequired, card.rewardTitle, card.rewards.length)
                    }
                  />
                </Link>
              </li>
            ))}
          </ul>
          <LinkButton href="/app" variant="secondary" size="lg">
            <Store aria-hidden="true" />
            Find more rewards near you
          </LinkButton>
        </>
      )}
    </>
  );
}

function Step({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-sunken text-ink-2 [&_svg]:size-5">
        {icon}
      </span>
      <div>
        <p className="text-[15px] font-medium text-ink">{title}</p>
        <p className="text-sm text-muted">{children}</p>
      </div>
    </li>
  );
}
