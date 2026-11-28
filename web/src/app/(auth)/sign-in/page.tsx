import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Notice, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { Wordmark } from "@/components/wordmark";
import { getCurrentCreator } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { enterDemo } from "./actions";
import { EmailForm } from "./_components/email-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link_invalid: "That sign-in link has expired or was already used. Ask for a new one below.",
  google_not_configured:
    "Google sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local. Use an email link for now.",
  google_failed: "Google sign-in didn't complete. Try again, or use an email link.",
};

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-5 py-12">
      <Wordmark />
      <Card className="w-full max-w-sm p-6">
        <Suspense fallback={<Skeleton className="h-64" />}>
          <SignIn searchParams={searchParams} />
        </Suspense>
      </Card>
      <p className="max-w-sm text-center text-[13px] leading-relaxed text-muted">
        New here? Signing in creates your account. Next you&apos;ll connect Instagram and build your
        creator profile.
      </p>
    </main>
  );
}

async function SignIn({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const creator = await getCurrentCreator();
  if (creator) redirect(creator.onboardingStep === "done" ? "/dashboard" : "/onboarding");

  const { error } = await searchParams;
  const message = typeof error === "string" ? ERRORS[error] : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-3xl tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm text-muted">With Google, or a link sent to your email.</p>
      </div>

      {message ? <Notice tone="warn">{message}</Notice> : null}

      {/* A plain anchor on purpose: /auth/google is a route handler that redirects to Google. */}
      <a
        href="/auth/google"
        className="inline-flex h-12 items-center justify-center gap-3 rounded-full border border-line-strong bg-surface text-base font-medium text-ink transition-colors hover:border-ink"
      >
        <GoogleMark />
        Continue with Google
      </a>

      <div className="flex items-center gap-3 text-xs text-muted" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>

      <EmailForm />

      {env.demoLoginEnabled ? (
        <form action={enterDemo} className="border-t border-line pt-5">
          <SubmitButton variant="accent" size="lg" className="w-full" pendingLabel="Setting up the demo…">
            Explore the demo account
          </SubmitButton>
          <p className="mt-2 text-center text-[13px] text-muted">
            A finished creator profile with ideas, projects and test history.
          </p>
        </form>
      ) : null}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" className="size-[18px]" aria-hidden>
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path fill="#FBBC05" d="M3.97 10.72a5.41 5.41 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3-2.33Z" />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}
