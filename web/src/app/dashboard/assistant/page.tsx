import { Lightbulb, Megaphone, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkButton } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { AI_MODEL, COPY_GOALS, COPY_GOAL_INFO, aiConfigured, digestFacts, ruleDigest } from "@/lib/services/assistant";
import { recommendations } from "@/lib/services/recommendations";
import { Copywriter, DigestCard } from "./_components/assistant-tools";

export const metadata: Metadata = { title: "Assistant" };

export default function AssistantPage() {
  return (
    <>
      <PageHeader
        title="Assistant"
        description="A marketing helper for owners who don't have time to be marketers. It reads your numbers, suggests what to send, and drafts the words. You always approve before anything goes out."
      />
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
  const suggestions = await recommendations(db, business, program, now);
  const aiOn = aiConfigured();

  return (
    <>
      <Card>
        <CardHeader
          title="Your week at a glance"
          action={aiOn ? <Badge tone="info">AI writing on · {AI_MODEL}</Badge> : <Badge>Built-in rules</Badge>}
        />
        <CardBody>
          <DigestCard initial={digest} aiOn={aiOn} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="What to do next"
          description="Each suggestion comes from your customers' behavior, with the number that triggered it."
        />
        <CardBody className="flex flex-col gap-3">
          {suggestions.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted">
              Nothing needs attention. Your automations are covering the customers who need a nudge.
            </p>
          ) : (
            suggestions.map((item) => (
              <div key={item.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-line p-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-ink-2">
                  {item.kind === "campaign" ? (
                    <Megaphone className="size-4" aria-hidden="true" />
                  ) : (
                    <Lightbulb className="size-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[13px] text-muted">{item.body}</p>
                  {item.impact ? (
                    <Badge tone="good" className="mt-2">
                      {item.impact}
                    </Badge>
                  ) : null}
                </div>
                <LinkButton href={item.action.href} variant="secondary" size="sm">
                  {item.action.label}
                </LinkButton>
              </div>
            ))
          )}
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
