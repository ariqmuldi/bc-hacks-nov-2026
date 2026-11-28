import { PowerOff } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { MessageScreen } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";
import { getStaffContext } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { requestNow } from "@/lib/request";
import { loadTapKeyContext, toBrandView } from "@/lib/services/customer-view";
import { CounterDisplay } from "./_components/counter-display";
import { getCounterState } from "./actions";

export const metadata: Metadata = {
  title: "Counter display",
  robots: { index: false, follow: false },
};

export default function CounterPage(props: PageProps<"/counter/[key]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-ink" role="status" aria-label="Loading the counter display" />}>
      <Counter params={props.params} />
    </Suspense>
  );
}

async function Counter({ params }: Pick<PageProps<"/counter/[key]">, "params">) {
  await requestNow();
  const { key } = await params;
  const db = await getDb();
  const found = await loadTapKeyContext(db, key);
  if (!found) notFound();

  // The codes on this screen hand out stamps, so only the business's own team may open it.
  const staff = await getStaffContext(found.business.slug);
  if (!staff) redirect(`/staff/${found.business.slug}?next=${encodeURIComponent(`/counter/${key}`)}`);

  const brand = await toBrandView(db, found);
  const state = await getCounterState(key);
  if (!state.ok) {
    return (
      <MessageScreen
        design={brand.design}
        icon={<PowerOff aria-hidden="true" />}
        title="This tap key is switched off"
        body={
          <p>
            &ldquo;{found.tapKey.name}&rdquo; was deactivated, so its codes no longer work. Turn it back on or pick
            another key in your dashboard.
          </p>
        }
      >
        <LinkButton href="/dashboard/tap-keys" variant="secondary" size="lg">
          Open tap keys
        </LinkButton>
        <LinkButton href={`/staff/${brand.slug}`} variant="ghost" size="lg">
          Open staff mode
        </LinkButton>
      </MessageScreen>
    );
  }

  return (
    <CounterDisplay
      brand={brand}
      tapKey={key}
      keyName={found.tapKey.name}
      stampsRequired={found.program.stampsRequired}
      initial={state}
    />
  );
}
