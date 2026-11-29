import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import {
  AI_MODEL,
  COPY_GOALS,
  COPY_GOAL_INFO,
  aiConfigured,
  digestFacts,
  ruleDigest,
  templatesUseDetails,
} from "@/lib/services/assistant";
import { Copywriter, DigestCard } from "./_components/assistant-tools";

export const metadata: Metadata = { title: "Assistant" };

export default function AssistantPage() {
  return (
    <>
      <PageHeader title="Assistant" />
      <Suspense fallback={<PageSkeleton />}>
        <Assistant />
      </Suspense>
    </>
  );
}

async function Assistant() {
  const { business, program } = await requireBusiness();
  const db = await getDb();
  const now = new Date();
  const facts = await digestFacts(db, business, program, now);
  const digest = ruleDigest(business, program, facts);
  const aiOn = aiConfigured();

  return (
    <>
      <Card>
        <CardHeader
          title="Your week at a glance"
          action={aiOn ? <Badge tone="info">AI writing on · {AI_MODEL}</Badge> : <Badge>Built-in rules</Badge>}
        />
        <CardBody>
          {/* Only the week-over-week lines; the rest is on Home, Customers and Analytics. */}
          <DigestCard initial={{ ...digest, points: digest.points.slice(0, 2) }} aiOn={aiOn} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Write a message"
          description="Tell the assistant what you're after and get three options that fit on a lock screen."
        />
        <CardBody>
          <Copywriter
            goals={COPY_GOALS.map((key) => ({
              key,
              label: COPY_GOAL_INFO[key].label,
              usesDetails: aiOn || templatesUseDetails(key),
            }))}
          />
        </CardBody>
        <p className="flex items-start gap-2 border-t border-line px-5 py-3 text-[13px] text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            The assistant never sends on its own, and drafts you send get the same weekly limit, quiet hours and
            opt-out checks.
            {aiOn
              ? " Customer names and contact details never go to the AI."
              : " Drafts come from Loop's proven templates."}
          </span>
        </p>
      </Card>
    </>
  );
}
