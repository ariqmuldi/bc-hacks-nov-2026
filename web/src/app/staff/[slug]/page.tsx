import { and, asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { Skeleton } from "@/components/ui/card";
import { getStaffContext } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { tapKeys } from "@/lib/db/schema";
import { getBaseUrl, requestNow } from "@/lib/request";
import { loadContextBySlug } from "@/lib/services/cards";
import { shiftActivity } from "@/lib/services/staff";
import { PinPad } from "./_components/pin-pad";
import { StaffConsole } from "./_components/staff-console";

export default function StaffPage(props: PageProps<"/staff/[slug]">) {
  return (
    <Suspense fallback={<StaffSkeleton />}>
      <StaffContent params={props.params} />
    </Suspense>
  );
}

async function StaffContent({ params }: Pick<PageProps<"/staff/[slug]">, "params">) {
  const { slug } = await params;
  const ctx = await getStaffContext(slug);

  if (!ctx) {
    // Not signed in, or no such business: tell the two apart before showing the PIN pad.
    await requestNow();
    const db = await getDb();
    const found = await loadContextBySlug(db, slug);
    if (!found) notFound();
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center gap-6 px-6 py-10">
        <Logo href={null} />
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{found.business.name}</h1>
          <p className="mt-1 text-sm text-muted">Staff mode</p>
        </div>
        <PinPad slug={slug} />
      </main>
    );
  }

  const db = await getDb();
  const now = new Date();
  const keys = await db
    .select({ id: tapKeys.id, publicId: tapKeys.publicId, name: tapKeys.name, mode: tapKeys.mode })
    .from(tapKeys)
    .where(and(eq(tapKeys.businessId, ctx.business.id), eq(tapKeys.active, true)))
    .orderBy(asc(tapKeys.createdAt));
  const activity = await shiftActivity(db, ctx.business, ctx.actor, now);
  const baseUrl = await getBaseUrl();

  return (
    <main className="flex-1">
      <StaffConsole
        slug={slug}
        businessName={ctx.business.name}
        design={ctx.business.design}
        actorName={ctx.actor.name}
        canManage={ctx.canManage}
        programStatus={ctx.business.status}
        joinUrl={`${baseUrl}/j/${ctx.business.slug}`}
        tapKeys={keys.map((key) => ({ id: key.id, publicId: key.publicId, name: key.name, secure: key.mode === "secure" }))}
        initialActivity={activity}
        initialNow={now.getTime()}
      />
    </main>
  );
}

function StaffSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-4" role="status" aria-label="Loading staff mode">
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-16" />
      <Skeleton className="h-12" />
      <Skeleton className="h-40" />
    </div>
  );
}
