import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, Eyebrow } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { PERSONAS } from "@/lib/instagram/personas";
import { compact } from "@/lib/utils";
import { connectSimulatedAccount } from "../actions";
import { StepHeader } from "./step-header";

export type ConnectError = "no_page" | "no_instagram" | "denied" | "failed" | "not_configured";

const ERRORS: ConnectError[] = ["no_page", "no_instagram", "denied", "failed", "not_configured"];

export function parseConnectError(value: string | string[] | undefined): ConnectError | null {
  return typeof value === "string" && (ERRORS as string[]).includes(value) ? (value as ConnectError) : null;
}

type FixIt = { title: string; lead: string; steps: string[] };

const SWITCH_TO_PROFESSIONAL =
  "In the Instagram app, open Settings, then Account type and tools, and choose Switch to professional account. Pick Creator or Business. It is free and you keep your posts and followers.";
const LINK_PAGE =
  "Still in Instagram, go to Edit profile, tap Page, and connect the Facebook Page (or create one there).";

const FIX_ITS: Record<ConnectError, FixIt> = {
  no_page: {
    title: "Your Facebook account doesn't manage a Page yet",
    lead: "Instagram only shares insights and lets apps publish for professional accounts that are linked to a Facebook Page. The Page can be empty.",
    steps: [
      "Create a Facebook Page from the Pages section of Facebook. A name and a category are enough.",
      SWITCH_TO_PROFESSIONAL,
      LINK_PAGE,
      "Come back here and connect again. When Facebook asks which Pages and Instagram accounts to share, select both.",
    ],
  },
  no_instagram: {
    title: "No professional Instagram account is linked to your Page",
    lead: "We found your Facebook Page, but there is no Instagram Business or Creator account connected to it. That usually means the account is still personal, or it was never linked.",
    steps: [
      SWITCH_TO_PROFESSIONAL,
      LINK_PAGE,
      "Come back here and connect again. On the Facebook screen, make sure the Instagram account is ticked, not only the Page.",
    ],
  },
  denied: {
    title: "The connection was cancelled",
    lead: "Nothing was connected. To work, the app needs to read your reels and their insights, publish trial reels for you, and read public numbers from the accounts you track.",
    steps: [
      "Connect again and continue through each Facebook screen.",
      "If you choose specific Pages and accounts, tick the Page and the Instagram account you post from.",
    ],
  },
  failed: {
    title: "Facebook didn't finish the connection",
    lead: "The login started but something went wrong on the way back. It is usually temporary.",
    steps: [
      "Try again in a moment.",
      "If this app is still in development mode on Meta, check that your Facebook account has a role on the app.",
    ],
  },
  not_configured: {
    title: "Instagram isn't set up on this server",
    lead: "META_APP_ID and META_APP_SECRET are not set, so there is no Facebook Login to send you to. You can still use a simulated account below.",
    steps: [],
  },
};

type Props = {
  /** Whether a Meta app is configured, so real accounts can connect. */
  metaConfigured: boolean;
  error: ConnectError | null;
};

// A plain anchor on purpose: /auth/instagram is a route handler that redirects to Facebook.
function ConnectLink({ children }: { children: ReactNode }) {
  return (
    <a href="/auth/instagram" className={buttonClass("primary", "lg")}>
      {children}
    </a>
  );
}

/** Step 1: connect Instagram through Facebook Login, or pick a simulated account. */
export function ConnectStep({ metaConfigured, error }: Props) {
  const fixIt = error ? FIX_ITS[error] : null;

  return (
    <div className="flex flex-col gap-8">
      <StepHeader title="Connect your Instagram">
        Your profile, your ideas and your edits are all built from your own reels, so this comes first.
      </StepHeader>

      {fixIt ? (
        <Notice tone="warn" className="flex flex-col gap-3 p-5">
          <p className="text-[15px] font-medium">{fixIt.title}</p>
          <p>{fixIt.lead}</p>
          {fixIt.steps.length > 0 ? (
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              {fixIt.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
          {metaConfigured ? (
            <div className="pt-1">
              <ConnectLink>Try again</ConnectLink>
            </div>
          ) : null}
        </Notice>
      ) : null}

      {metaConfigured ? (
        <Card className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1.5">
            <p className="text-base font-medium text-ink">Connect with Facebook Login</p>
            <p className="text-sm leading-relaxed text-muted">
              Your account must be an Instagram Business or Creator account linked to a Facebook Page. We check
              that after you log in and walk you through fixing it if not.
            </p>
          </div>
          <ul className="flex flex-col gap-2 text-sm leading-relaxed text-ink-soft">
            <li className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink" aria-hidden />
              Imports your last 50 reels with captions and metrics.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink" aria-hidden />
              Posts the variants you approve as trial reels, and reads how they do.
            </li>
            <li className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink" aria-hidden />
              Reads public numbers from the accounts you choose to track.
            </li>
          </ul>
          {fixIt ? null : (
            <div>
              <ConnectLink>Connect Instagram</ConnectLink>
            </div>
          )}
          <p className="text-[13px] leading-snug text-muted">
            Why Facebook and not Instagram Login: trending audio and competitor data are only available to apps
            connected this way.
          </p>
        </Card>
      ) : error === "not_configured" ? null : (
        <Notice tone="info">
          No Meta app is configured on this server, so the account, posting and insights are simulated. Pick
          the kind of creator to try it as. Set META_APP_ID and META_APP_SECRET to connect a real account.
        </Notice>
      )}

      <section className="flex flex-col gap-4" aria-labelledby="simulated-heading">
        <div className="flex flex-col gap-1">
          <Eyebrow>{metaConfigured ? "Or try it first" : "Simulated accounts"}</Eyebrow>
          <h2 id="simulated-heading" className="font-display text-2xl tracking-tight text-ink">
            Use a simulated account
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-muted">
            A made-up creator with 50 past reels and believable numbers. Nothing is posted anywhere, and test
            results come from a simulator, not from Instagram.
          </p>
        </div>

        <ul className="grid gap-3 sm:grid-cols-2">
          {PERSONAS.map((persona) => (
            <li key={persona.key}>
              <Card className="flex h-full flex-col gap-4 p-5">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-medium text-ink">{persona.label}</p>
                    <Badge tone="outline">Simulated</Badge>
                  </div>
                  <p className="truncate font-mono text-xs text-muted">@{persona.handle}</p>
                  <p className="text-sm leading-relaxed text-ink-soft">{persona.niche}</p>
                </div>
                <dl className="mt-auto flex gap-6">
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Followers</dt>
                    <dd className="font-mono text-sm text-ink tabular-nums">{compact(persona.followers)}</dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Median views</dt>
                    <dd className="font-mono text-sm text-ink tabular-nums">{compact(persona.medianViews)}</dd>
                  </div>
                </dl>
                <form action={connectSimulatedAccount}>
                  <input type="hidden" name="persona" value={persona.key} />
                  <SubmitButton
                    variant={metaConfigured ? "outline" : "primary"}
                    className="w-full"
                    pendingLabel="Connecting…"
                  >
                    Use this account
                  </SubmitButton>
                </form>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
