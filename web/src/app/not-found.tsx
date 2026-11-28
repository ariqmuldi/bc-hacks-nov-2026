import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-16 text-center">
      <Logo />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">We couldn&apos;t find that page</h1>
        <p className="mt-2 max-w-md text-sm text-muted">
          The link may be old or mistyped. If you were trying to collect a stamp, ask the staff to tap your phone
          again.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <LinkButton href="/wallet" variant="secondary">
          My cards
        </LinkButton>
        <LinkButton href="/">Loop home</LinkButton>
      </div>
    </div>
  );
}
