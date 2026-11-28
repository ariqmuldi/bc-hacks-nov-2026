import { ScanLine } from "lucide-react";
import { Logo } from "@/components/logo";
import { LinkButton } from "@/components/ui/button";

/** Staff mode lives at /staff/<business>. This page helps people who arrive without the business part. */
export default function StaffIndexPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 py-12 text-center">
      <Logo />
      <span className="flex size-14 items-center justify-center rounded-2xl bg-ink text-white">
        <ScanLine className="size-7" aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">Staff mode</h1>
      <p className="text-sm text-muted">
        Each business has its own staff link. Ask your manager for it, or open it from the dashboard with
        &ldquo;Open staff mode&rdquo;. It looks like <span className="font-mono text-ink-2">/staff/your-business</span>.
      </p>
      <LinkButton href="/dashboard" variant="secondary" size="lg">
        Go to the dashboard
      </LinkButton>
    </main>
  );
}
