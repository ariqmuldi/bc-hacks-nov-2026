import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { SEGMENTS } from "@/lib/db/json-types";
import type { Segment } from "@/lib/db/json-types";
import { MESSAGE_HARD_LIMIT, rewardInSentence } from "@/lib/domain/message-text";
import { estimateAllAudiences } from "@/lib/services/campaigns";
import { formatClock, zonedParts } from "@/lib/time";
import { Composer } from "./_components/composer";

export const metadata: Metadata = { title: "New broadcast" };

export default function NewBroadcastPage(props: PageProps<"/dashboard/campaigns/new">) {
  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/dashboard/campaigns" className="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Campaigns
        </Link>
        <PageHeader
          title="New broadcast"
          description="A one-off message to one group of customers. It appears on their lock screen and stays on their card."
        />
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <ComposerLoader searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

const pad = (value: number) => String(value).padStart(2, "0");

async function ComposerLoader({ searchParams }: Pick<PageProps<"/dashboard/campaigns/new">, "searchParams">) {
  const { business, program } = await requireBusiness();
  const params = await searchParams;
  const db = await getDb();
  const now = new Date();
  const estimates = await estimateAllAudiences(db, business, program, now);

  const requested = SEGMENTS.find((segment) => segment === params.segment);
  const segment: Segment = requested && requested !== "removed" ? requested : "all";
  const body = typeof params.body === "string" ? params.body.slice(0, MESSAGE_HARD_LIMIT) : "";
  const soon = zonedParts(new Date(now.getTime() + 5 * 60_000), business.timezone);
  const settings = business.settings;

  return (
    <Composer
      businessName={business.name}
      vars={{
        business: business.name,
        firstName: "Sam",
        stamps: Math.max(1, program.stampsRequired - 1),
        required: program.stampsRequired,
        reward: rewardInSentence(program.rewardTitle),
        expiryDate: "Sunday",
      }}
      estimates={estimates}
      defaults={{ segment, body, holdoutPercent: settings.holdoutPercent }}
      capPerWeek={settings.marketingCapPerWeek}
      quietHours={`${formatClock(`${pad(settings.quietHoursStart)}:00`)} to ${formatClock(`${pad(settings.quietHoursEnd)}:00`)}`}
      timeZoneLabel={`${business.timezone.split("/").pop()?.replace(/_/g, " ") ?? business.timezone} time`}
      minSchedule={`${soon.year}-${pad(soon.month)}-${pad(soon.day)}T${pad(soon.hour)}:${pad(soon.minute)}`}
    />
  );
}
