import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "../_components/auth-forms";

export const metadata: Metadata = { title: "Create your account" };

export default function SignupPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Put your stamp card in every wallet</h1>
        <p className="mt-1 text-sm text-muted">
          Set up takes about 15 minutes. Already have an account?{" "}
          <Link href="/login" className="font-medium text-ink underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </div>
      <SignupForm />
      <p className="text-[13px] text-muted">
        By creating an account you agree to message customers only with their consent and within Loop&apos;s
        messaging limits.
      </p>
    </div>
  );
}
