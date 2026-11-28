import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { DEMO_OWNER } from "@/lib/db/seed-data";
import { LoginForm } from "../_components/auth-forms";
import { demoLogin } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to your dashboard</h1>
        <p className="mt-1 text-sm text-muted">
          New here?{" "}
          <Link href="/signup" className="font-medium text-ink underline underline-offset-4">
            Create a business account
          </Link>
        </p>
      </div>
      <Suspense fallback={<LoginForm next={null} />}>
        <LoginWithParams searchParams={props.searchParams} />
      </Suspense>
      <div className="flex items-center gap-3 text-xs text-faint">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
      <form action={demoLogin} className="flex flex-col gap-2">
        <SubmitButton variant="secondary" size="lg" pendingLabel="Opening the demo…">
          Explore the demo café
        </SubmitButton>
        <p className="text-center text-[13px] text-muted">
          Signs you in as {DEMO_OWNER.email}, the owner of a sample café with simulated customers.
        </p>
      </form>
    </div>
  );
}

async function LoginWithParams({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : null;
  return (
    <>
      {params.demo === "missing" ? (
        <FormMessage tone="info">
          Demo data isn&apos;t loaded on this server (LOOP_SEED_DEMO is off). Create an account instead.
        </FormMessage>
      ) : null}
      <LoginForm next={next} />
    </>
  );
}
