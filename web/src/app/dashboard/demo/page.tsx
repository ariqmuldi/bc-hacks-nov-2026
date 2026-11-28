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
      <PageHeader
        title="Try it as a customer"
        description="Walk through joining, stamping and redeeming without leaving your desk. Handy for training staff and for showing people how it works."
      />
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
        <CardHeader
          title="On a real phone"
          description="Scan to join the way a customer would from your counter poster."
        />
        <CardBody className="flex flex-wrap items-start gap-6">
          <div className="w-36 shrink-0 overflow-hidden rounded-xl border border-line p-2">
            <QrCode value={joinUrl} label={`Join ${business.name}`} />
          </div>
          <div className="flex min-w-0 flex-1 basis-64 flex-col gap-3">
            <p className="font-mono text-[13px] break-all text-ink-2">{joinUrl}</p>
            {isLocal ? (
              <p className="rounded-xl border border-warn/25 bg-warn-soft px-3 py-2 text-[13px] text-warn">
                This link points at localhost, which a phone can&apos;t reach. Open the dashboard through your
                computer&apos;s network address or a tunnel, or set APP_URL, and this code will update.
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
