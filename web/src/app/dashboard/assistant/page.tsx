import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { AI_MODEL, COPY_GOALS, COPY_GOAL_INFO, aiConfigured, digestFacts, ruleDigest } from "@/lib/services/assistant";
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
            aiOn={aiOn}
            goals={COPY_GOALS.map((key) => ({ key, label: COPY_GOAL_INFO[key].label }))}
          />
        </CardBody>
      </Card>

      <Card className="bg-sunken">
        <CardBody className="flex items-start gap-3 text-[13px] text-ink-2">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          <p>
            The assistant can&apos;t send anything on its own. Every message it drafts goes through the same weekly
            limit, quiet hours and opt-out checks as one you write yourself, and shows up in your campaign results.
            {aiOn
              ? " AI drafts are written from your business name, program and the details you type; customer names and contact details are never sent to the AI."
              : " AI writing is off on this server because no Anthropic API key is set, so drafts come from Loop's built-in templates."}
          </p>
        </CardBody>
      </Card>
    </>
  );
}
