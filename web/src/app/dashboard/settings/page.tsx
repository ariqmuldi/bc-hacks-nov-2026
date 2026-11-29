import { CircleCheck, CircleDashed, ExternalLink, Play, Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { Badge, Card, CardBody, CardHeader, PageHeader, PageSkeleton } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import type { Role } from "@/lib/auth/dal";
import { databaseMode } from "@/lib/db/client";
import { CATEGORIES } from "@/lib/db/json-types";
import type { Business } from "@/lib/db/schema";
import { CATEGORY_INFO, DEFAULT_HOURS, PLATFORM_MAX_MARKETING_PER_WEEK } from "@/lib/domain/defaults";
import { can } from "@/lib/domain/roles";
import { appPushConfig } from "@/lib/push/apns";
import { getBaseUrl } from "@/lib/request";
import { aiConfigured } from "@/lib/services/assistant";
import { centsToDollarsInput } from "@/lib/services/staff-utils";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { CoverPhoto } from "../_components/business-photo";
import { setStatusAction } from "./actions";
import { PauseProgramButton } from "./_components/pause-program-button";
import { GuardrailsForm, ProfileForm } from "./_components/settings-forms";

export const metadata: Metadata = { title: "Settings" };

const TABS = [
  { key: "profile", label: "Business profile" },
  { key: "messaging", label: "Messaging limits" },
  { key: "status", label: "Go live & links" },
  { key: "integrations", label: "Integrations" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export default function SettingsPage(props: PageProps<"/dashboard/settings">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }: Pick<PageProps<"/dashboard/settings">, "searchParams">) {
  const { business, role } = await requireBusiness();
  const requested = (await searchParams).tab;
  // The audit log moved to Activity; keep old links working.
  if (requested === "audit") redirect("/dashboard/activity?filter=audit");
  const tab: TabKey = TABS.find((item) => item.key === requested)?.key ?? "profile";

  return (
    <>
      <PageHeader title="Settings" />
      <LinkTabs
        label="Settings sections"
        active={tab}
        items={TABS.map((item) => ({ key: item.key, label: item.label, href: `/dashboard/settings?tab=${item.key}` }))}
        className="self-start"
      />
      {tab === "profile" ? <ProfileTab business={business} /> : null}
      {tab === "messaging" ? <MessagingTab business={business} /> : null}
      {tab === "status" ? <StatusTab business={business} role={role} /> : null}
      {tab === "integrations" ? <IntegrationsTab business={business} /> : null}
    </>
  );
}

function ProfileTab({ business }: { business: Business }) {
  return (
    <>
      <CoverPhoto business={business} />
      <Card>
        <CardHeader title="Business profile" />
        <CardBody>
          <ProfileForm
            categories={CATEGORIES.map((value) => ({ value, label: CATEGORY_INFO[value].label }))}
            initial={{
              name: business.name,
              category: business.category,
              tagline: business.tagline,
              description: business.description,
              address: business.address,
              city: business.city,
              latitude: business.latitude === null ? "" : String(business.latitude),
              longitude: business.longitude === null ? "" : String(business.longitude),
              phone: business.phone ?? "",
              website: business.website ?? "",
              avgOrderValue: centsToDollarsInput(business.avgOrderValueCents),
              hours: business.hours ?? DEFAULT_HOURS,
            }}
          />
        </CardBody>
      </Card>
    </>
  );
}

function MessagingTab({ business }: { business: Business }) {
  return (
    <Card>
      <CardHeader title="Messaging limits" />
      <CardBody>
        <GuardrailsForm settings={business.settings} platformMax={PLATFORM_MAX_MARKETING_PER_WEEK} />
      </CardBody>
    </Card>
  );
}

async function StatusTab({ business, role }: { business: Business; role: Role }) {
  const baseUrl = await getBaseUrl();
  const links = [
    {
      label: "Join link",
      href: `/j/${business.slug}`,
      url: `${baseUrl}/j/${business.slug}`,
      help: "Where customers add your card.",
    },
    {
      label: "Counter poster",
      href: `/poster/${business.slug}`,
      url: `${baseUrl}/poster/${business.slug}`,
      help: "Printable join QR code.",
    },
    {
      label: "Staff mode",
      href: `/staff/${business.slug}`,
      url: `${baseUrl}/staff/${business.slug}`,
      help: "For the counter device.",
    },
  ];
  const state = {
    draft: {
      badge: <Badge tone="warn">Not live yet</Badge>,
      text: "Customers can't join until you go live.",
    },
    live: {
      badge: <Badge tone="good">Live</Badge>,
      text: "Customers can join and collect stamps.",
    },
    paused: {
      badge: <Badge tone="neutral">Paused</Badge>,
      text: "Customers can't join or collect stamps. Earned rewards still work.",
    },
  }[business.status];

  return (
    <>
      <Card>
        <CardHeader title="Program status" action={state.badge} />
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-xl text-sm text-ink-2">{state.text}</p>
          {!can(role, "status") ? (
            <p className="text-[13px] text-muted">Only an owner can go live or pause the program.</p>
          ) : business.status === "live" ? (
            <PauseProgramButton />
          ) : (
            <form action={setStatusAction}>
              <input type="hidden" name="status" value="live" />
              <SubmitButton variant="brand" pendingLabel="Going live…">
                {business.status === "draft" ? <Rocket aria-hidden="true" /> : <Play aria-hidden="true" />}
                {business.status === "draft" ? "Go live" : "Resume the program"}
              </SubmitButton>
            </form>
          )}
        </CardBody>
        <CardBody className="border-t border-line">
          <p className="flex items-start gap-2 text-[13px] text-muted">
            {business.verifiedAt ? (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden="true" />
            ) : (
              <CircleDashed className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            )}
            {business.verifiedAt
              ? "Verified. Listed in the Loop app."
              : "Waiting for verification before you're listed in the Loop app."}
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Your links" />
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {links.map((link) => (
            <li key={link.label} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-medium text-ink">{link.label}</p>
                <p className="text-[13px] text-muted">{link.help}</p>
                <p className="mt-0.5 font-mono text-xs break-all text-ink-2">{link.url}</p>
              </div>
              <Link
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-brand-ink hover:bg-sunken pointer-coarse:h-11"
              >
                Open
                <ExternalLink className="size-3 text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

type Integration = { name: string; ready: boolean; badge: string; status: string; meaning: ReactNode };

function IntegrationsTab({ business }: { business: Business }) {
  const mode = databaseMode();
  const appUrl = process.env.APP_URL?.replace(/\/+$/, "") || null;
  const apple = isAppleWalletConfigured();
  const google = isGoogleWalletConfigured();
  const push = appPushConfig() !== null;
  const ai = aiConfigured();

  const items: Integration[] = [
    {
      name: "Public address (APP_URL)",
      ready: appUrl !== null,
      badge: appUrl ? "Set" : "Not set",
      status: appUrl ?? "Using the address of each request",
      meaning: appUrl
        ? "Used in card links and QR codes."
        : "Set this before handing out cards.",
    },
    {
      name: "Database",
      ready: mode === "postgres",
      badge: mode === "postgres" ? "PostgreSQL" : "Built-in",
      status: mode === "postgres" ? "PostgreSQL (DATABASE_URL)" : "Built-in database on this machine",
      meaning:
        mode === "postgres"
          ? "Data lives in PostgreSQL."
          : "Fine for demos. Set DATABASE_URL to host it.",
    },
    {
      name: "Apple Wallet",
      ready: apple,
      badge: apple ? "Connected" : "Not connected",
      status: apple ? "Signing certificate loaded" : "No signing certificate",
      meaning: apple
        ? "iPhone customers get a Wallet pass."
        : "iPhone customers get the web card instead.",
    },
    {
      name: "Google Wallet",
      ready: google,
      badge: google ? "Connected" : "Not connected",
      status: google ? "Issuer account loaded" : "No issuer account",
      meaning: google
        ? "Android customers get a Wallet card."
        : "Android customers get the web card instead.",
    },
    {
      name: "Loop app notifications",
      ready: push,
      badge: push ? "Connected" : "Not connected",
      status: push ? "Push key loaded" : "No push key",
      meaning: push
        ? "Messages reach the Loop app when closed."
        : "The app only gets messages while open.",
    },
    {
      name: "AI assistant",
      ready: ai,
      badge: ai ? "Connected" : "Not connected",
      status: ai ? "Anthropic credentials loaded" : "No ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN",
      meaning: ai
        ? "The assistant writes with AI."
        : "The assistant uses built-in templates.",
    },
  ];

  return (
    <Card>
      <CardHeader title="What's connected" description="Set in the server's environment." />
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {items.map((item) => (
          <li key={item.name} className="flex flex-wrap items-start gap-3 px-5 py-4">
            <div className="min-w-0 flex-1 basis-64">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                {item.name}
                <Badge tone={item.ready ? "good" : "neutral"}>{item.badge}</Badge>
              </p>
              <p className="mt-0.5 font-mono text-xs break-all text-ink-2">{item.status}</p>
              <p className="mt-1 max-w-2xl text-[13px] text-muted">{item.meaning}</p>
            </div>
          </li>
        ))}
      </ul>
      {business.isDemo ? (
        <CardBody className="border-t border-line">
          <p className="text-[13px] text-muted">
            Demo data: customers are simulated.
          </p>
        </CardBody>
      ) : null}
    </Card>
  );
}
