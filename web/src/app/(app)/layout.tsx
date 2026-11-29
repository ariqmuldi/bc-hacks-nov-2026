import { Suspense } from "react";
import { AccountBadge, InboxLink } from "@/components/app-shell/account";
import { NavLinks } from "@/components/app-shell/nav-links";
import { Skeleton } from "@/components/ui/misc";
import { Wordmark } from "@/components/wordmark";

// The frame around every signed-in page. Nothing here waits on the session at
// the top level: the parts that need it sit behind their own boundaries, so the
// shell is static and navigations between pages feel instant.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col lg:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-line px-4 py-6 lg:flex">
        <Wordmark href="/dashboard" className="px-2" />
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
          <Suspense fallback={<NavLinks variant="sidebar" inert />}>
            <NavLinks variant="sidebar" />
          </Suspense>
          <Suspense fallback={null}>
            <InboxLink />
          </Suspense>
        </nav>
        <Suspense fallback={<Skeleton className="h-14" />}>
          <AccountBadge />
        </Suspense>
      </aside>

      <header className="flex items-center justify-between border-b border-line px-4 py-3 lg:hidden">
        <Wordmark href="/dashboard" />
        <Suspense fallback={null}>
          <InboxLink compact />
        </Suspense>
      </header>

      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 pt-6 pb-28 sm:px-8 lg:py-10">
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <Suspense fallback={<NavLinks variant="tabs" inert />}>
          <NavLinks variant="tabs" />
        </Suspense>
      </nav>
    </div>
  );
}
