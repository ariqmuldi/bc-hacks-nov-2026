import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { and, asc, eq } from "drizzle-orm";
import { QrCode } from "@/components/qr-code";
import { LinkButton } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { tapKeys } from "@/lib/db/schema";
import { getBaseUrl } from "@/lib/request";
import { DemoPhone } from "./_components/demo-phone";

export const metadata: Metadata = { title: "Try it as a customer" };

export default function DemoPage() {
  return (
    <>
      <PageHeader title="Try it as a customer" />
      <Suspense fallback={<PageSkeleton />}>
        <Demo />
      </Suspense>
    </>
  );
}

async function Demo() {
  const { business } = await requireBusiness();
  const db = await getDb();
  const baseUrl = await getBaseUrl();
  const [tapKey] = await db
    .select()
    .from(tapKeys)
    .where(and(eq(tapKeys.businessId, business.id), eq(tapKeys.active, true)))
    .orderBy(asc(tapKeys.createdAt))
    .limit(1);
  const joinUrl = `${baseUrl}/j/${business.slug}`;
  const isLocal = baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1");

  return (
    <>
      <Card>
        <CardBody>
          <DemoPhone />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="On a real phone" description="Scan to join." />
        <CardBody className="flex flex-wrap items-start gap-6">
          <div className="w-36 shrink-0 overflow-hidden rounded-xl border border-line p-2">
            <QrCode value={joinUrl} label={`Join ${business.name}`} />
          </div>
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-3">
            <p className="font-mono text-[13px] break-all text-ink-2">{joinUrl}</p>
            {isLocal ? (
              <p className="rounded-xl border border-warn/25 bg-warn-soft px-3 py-2 text-[13px] text-warn">
                A phone can&apos;t reach localhost. Set APP_URL or use a tunnel.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {tapKey ? (
                <LinkButton href={`/counter/${tapKey.publicId}`} variant="secondary" size="sm" external>
                  Counter display
                  <ExternalLink aria-hidden="true" />
                </LinkButton>
              ) : null}
              <LinkButton href={`/poster/${business.slug}`} variant="secondary" size="sm" external>
                Counter poster
                <ExternalLink aria-hidden="true" />
              </LinkButton>
              <LinkButton href={`/staff/${business.slug}`} variant="secondary" size="sm" external>
                Staff mode
                <ExternalLink aria-hidden="true" />
              </LinkButton>
            </div>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
