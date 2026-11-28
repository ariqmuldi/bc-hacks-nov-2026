import { CircleCheck, CircleDashed, ExternalLink, Pause, Play, Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, PageSkeleton } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { LinkTabs } from "@/components/ui/tabs";
import { requireBusiness } from "@/lib/auth/dal";
import { databaseMode, getDb } from "@/lib/db/client";
import { CATEGORIES } from "@/lib/db/json-types";
import type { Business } from "@/lib/db/schema";
import { CATEGORY_INFO, DEFAULT_HOURS, PLATFORM_MAX_MARKETING_PER_WEEK } from "@/lib/domain/defaults";
import { appPushConfig } from "@/lib/push/apns";
import { getBaseUrl } from "@/lib/request";
import { listAuditLog } from "@/lib/services/staff";
import { centsToDollarsInput } from "@/lib/services/staff-utils";
import { formatDateTime } from "@/lib/time";
import { isAppleWalletConfigured } from "@/lib/wallet/apple-config";
import { isGoogleWalletConfigured } from "@/lib/wallet/google";
import { setStatusAction } from "./actions";
import { GuardrailsForm, ProfileForm } from "./_components/settings-forms";

export const metadata: Metadata = { title: "Settings" };

const TABS = [
  { key: "profile", label: "Business profile" },
  { key: "messaging", label: "Messaging limits" },
  { key: "status", label: "Go live & links" },
  { key: "integrations", label: "Integrations" },
  { key: "audit", label: "Audit log" },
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
  const { business } = await requireBusiness();
  const requested = (await searchParams).tab;
  const tab: TabKey = TABS.find((item) => item.key === requested)?.key ?? "profile";

  return (
    <>
      <PageHeader title="Settings" description={`How ${business.name} appears to customers, and the limits Loop keeps for you.`} />
      <LinkTabs
        label="Settings sections"
        active={tab}
        items={TABS.map((item) => ({ key: item.key, label: item.label, href: `/dashboard/settings?tab=${item.key}` }))}
        className="self-start"
      />
      {tab === "profile" ? <ProfileTab business={business} /> : null}
      {tab === "messaging" ? <MessagingTab business={business} /> : null}
      {tab === "status" ? <StatusTab business={business} /> : null}
      {tab === "integrations" ? <IntegrationsTab business={business} /> : null}
      {tab === "audit" ? <AuditTab business={business} /> : null}
    </>
  );
}

function ProfileTab({ business }: { business: Business }) {
  return (
    <Card>
      <CardHeader
        title="Business profile"
        description="Feeds your listing in the Loop app and the back of every card. Saving updates existing cards quietly."
      />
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
  );
}

function MessagingTab({ business }: { business: Business }) {
  return (
    <Card>
      <CardHeader
        title="Messaging limits"
        description="These guardrails apply to every automation and broadcast, including ones the assistant suggests."
      />
      <CardBody>
        <GuardrailsForm settings={business.settings} platformMax={PLATFORM_MAX_MARKETING_PER_WEEK} />
      </CardBody>
    </Card>
  );
}

async function StatusTab({ business }: { business: Business }) {
  const baseUrl = await getBaseUrl();
  const links = [
    {
      label: "Join link",
      href: `/j/${business.slug}`,
      url: `${baseUrl}/j/${business.slug}`,
      help: "Customers who scan the counter poster land here to add your card.",
    },
    {
      label: "Counter poster",
      href: `/poster/${business.slug}`,
      url: `${baseUrl}/poster/${business.slug}`,
      help: "A printable page with the join QR code.",
    },
    {
      label: "Staff mode",
      href: `/staff/${business.slug}`,
      url: `${baseUrl}/staff/${business.slug}`,
      help: "For the counter phone or tablet. Staff sign in with their PIN.",
    },
  ];
  const state = {
    draft: {
      badge: <Badge tone="warn">Not live yet</Badge>,
      text: "Customers can't join or collect stamps until you go live. Your team can still test taps and staff mode. Check your card design and program rules first.",
    },
    live: {
      badge: <Badge tone="good">Live</Badge>,
      text: "Customers can join and collect stamps. Automations you've switched on are sending.",
    },
    paused: {
      badge: <Badge tone="neutral">Paused</Badge>,
      text: "Customers can't join or collect stamps, automations stop sending, and you're hidden from the Loop app. Rewards already earned can still be redeemed in staff mode. Cards stay in customers' wallets and nothing is lost.",
    },
  }[business.status];

  return (
    <>
      <Card>
        <CardHeader title="Program status" action={state.badge} />
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-xl text-sm text-ink-2">{state.text}</p>
          <form action={setStatusAction}>
            <input type="hidden" name="status" value={business.status === "live" ? "paused" : "live"} />
            {business.status === "live" ? (
              <SubmitButton variant="secondary" pendingLabel="Pausing…">
                <Pause aria-hidden="true" />
                Pause the program
              </SubmitButton>
            ) : (
              <SubmitButton variant="brand" pendingLabel="Going live…">
                {business.status === "draft" ? <Rocket aria-hidden="true" /> : <Play aria-hidden="true" />}
                {business.status === "draft" ? "Go live" : "Resume the program"}
              </SubmitButton>
            )}
          </form>
        </CardBody>
        <CardBody className="border-t border-line">
          <p className="flex items-start gap-2 text-[13px] text-muted">
            {business.verifiedAt ? (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" aria-hidden="true" />
            ) : (
              <CircleDashed className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            )}
            {business.verifiedAt
              ? "Verified by Loop. Your business is listed in the Loop app while the program is live."
              : "Waiting for Loop to verify your business. You can issue cards now; the listing in the Loop app appears once you're verified."}
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Your links" description="Share these or open them on the counter device." />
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
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-ink hover:bg-sunken"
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
  const ai = Boolean(process.env.ANTHROPIC_API_KEY);

  const items: Integration[] = [
    {
      name: "Public address (APP_URL)",
      ready: appUrl !== null,
      badge: appUrl ? "Set" : "Not set",
      status: appUrl ?? "Using the address of each request",
      meaning: appUrl
        ? "Links in cards, QR codes and posters use this address."
        : "Links use whatever address each request came in on. That works on this computer, but a card link made at localhost can't open on a customer's phone. Set APP_URL to your public https address before handing out cards.",
    },
    {
      name: "Database",
      ready: mode === "postgres",
      badge: mode === "postgres" ? "PostgreSQL" : "Built-in",
      status: mode === "postgres" ? "PostgreSQL (DATABASE_URL)" : "Built-in database on this machine",
      meaning:
        mode === "postgres"
          ? "Data lives in your PostgreSQL database."
          : "Data is stored in the app's .data folder on this machine. Fine for trying things out and for a demo from one laptop. Set DATABASE_URL to a PostgreSQL database before hosting it.",
    },
    {
      name: "Apple Wallet",
      ready: apple,
      badge: apple ? "Connected" : "Not connected",
      status: apple ? "Signing certificate loaded" : "No signing certificate",
      meaning: apple
        ? "Customers on iPhone can add a signed pass. Changes are pushed to their phone, and message changes show on the lock screen."
        : "Customers on iPhone get the web card and the card in the Loop app instead of a Wallet pass, so no lock-screen messages reach Apple Wallet. Add the Apple Wallet settings listed in web/.env.example to turn passes on.",
    },
    {
      name: "Google Wallet",
      ready: google,
      badge: google ? "Connected" : "Not connected",
      status: google ? "Issuer account loaded" : "No issuer account",
      meaning: google
        ? "Customers on Android can save the card to Google Wallet, and updates are sent to it."
        : "Customers on Android get the web card instead. Add the Google Wallet settings listed in web/.env.example to turn it on.",
    },
    {
      name: "Loop app notifications",
      ready: push,
      badge: push ? "Connected" : "Not connected",
      status: push ? "Push key loaded" : "No push key",
      meaning: push
        ? "Messages are also pushed to customers who use the Loop iPhone app."
        : "The Loop app still shows messages when it's open, by checking for new ones. Add the app push settings listed in web/.env.example to reach closed apps.",
    },
    {
      name: "AI assistant",
      ready: ai,
      badge: ai ? "Connected" : "Not connected",
      status: ai ? "API key loaded" : "No API key",
      meaning: ai
        ? "The assistant can write message wording and summaries with AI."
        : "Suggestions on the Home and Assistant pages come from built-in rules based on your numbers. Add ANTHROPIC_API_KEY for AI-written wording.",
    },
  ];

  return (
    <Card>
      <CardHeader
        title="What's connected on this server"
        description="Set by whoever runs the server, in its environment settings. Nothing here can be changed from the dashboard."
      />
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
            This business is demo data: its customers and history are simulated, so no real phones receive anything.
          </p>
        </CardBody>
      ) : null}
    </Card>
  );
}

async function AuditTab({ business }: { business: Business }) {
  const db = await getDb();
  const entries = await listAuditLog(db, business.id, 100);
  const TYPE_LABELS: Record<string, string> = {
    user: "Team",
    staff: "Staff",
    system: "Automatic",
    ai: "Assistant",
    admin: "Loop admin",
  };
  return (
    <Card>
      <CardHeader
        title="Audit log"
        description="The latest 100 manual adjustments, setting changes and team changes, with who made them."
      />
      {entries.length === 0 ? (
        <EmptyState title="Nothing logged yet" description="Manual stamp changes and setting changes will appear here." />
      ) : (
        <div className="mt-3 overflow-x-auto border-t border-line">
          <table className="w-full min-w-[560px] text-left text-[13px]">
            <thead className="bg-sunken text-muted">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">
                  When
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Who
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  What changed
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-t border-line align-top">
                  <td className="px-5 py-2 whitespace-nowrap text-muted">
                    {formatDateTime(entry.createdAt, business.timezone)}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="text-ink">{entry.actorName || "Loop"}</span>{" "}
                    <span className="text-muted">· {TYPE_LABELS[entry.actorType] ?? entry.actorType}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-2">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
